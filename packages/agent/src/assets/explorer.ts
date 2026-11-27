import { randomUUID } from 'node:crypto';
import type { Project, Target } from '@bkb/protocol';
import {
  assetRegistrationMessageSchema,
  explorerActionSchema,
  explorerEntrySchema,
  MAX_ASSET_ENTRIES,
  MAX_ASSET_INVENTORIES,
  MAX_ASSET_INVENTORY_BYTES,
  MAX_ASSET_PAGE_ENTRIES,
  MAX_ASSET_PAGE_BYTES,
} from '@bkb/protocol/asset-explorer';
import type {
  ExplorerAction,
  ExplorerEntry,
  ExplorerResult,
  ExplorerSummary,
  ExplorerFile,
} from '@bkb/protocol/asset-explorer';
import { assertMetroOwnership, metroEndpointKey, normalizeMetroEndpoint } from '../metro-endpoint';
import { assetKind, collectMetroAssets, metroInventoryUrl } from './explorer-metro';
import { expoRouterRoot } from './router-root';
import { measureInventory, explorerFileKey } from './measure';

interface Inventory {
  summary: ExplorerSummary;
  entries: ExplorerEntry[];
  token: string;
  root: string;
  sequence: number;
  target?: Target;
  files?: Map<string, ExplorerFile>;
}
export class AssetExplorer {
  private readonly inventories = new Map<string, Inventory>();
  private readonly jobs = new Map<string, AbortController>();
  constructor(
    private readonly projects: Map<string, Project>,
    private readonly targets: Map<string, Target>,
  ) {}

  request(input: ExplorerAction): ExplorerResult {
    const action = explorerActionSchema.parse(input);
    const project = this.project(action.workspaceId);
    if (action.operation === 'collect') this.collect(project, action);
    if (action.operation === 'measure') this.measure(project, action);
    if (action.operation === 'cancel' || action.operation === 'forget') {
      const inventory = this.owned(project, action.inventoryId);
      if (inventory.summary.source === 'runtime-registration' && action.operation === 'cancel')
        throw new Error('Runtime registration is stopped by disposing its SDK connection.');
      this.cancel(inventory);
      if (action.operation === 'forget') this.inventories.delete(action.inventoryId);
    }
    const inventories = [...this.inventories.values()]
      .filter((inventory) => this.sameWorkspace(inventory, project))
      .map((inventory) => this.summary(inventory));
    if (action.operation === 'file') {
      const inventory = this.owned(project, action.inventoryId);
      this.requireGeneration(inventory, action.generation);
      const file = inventory.files?.get(explorerFileKey(action.entryId, action.variant));
      if (!file) throw new Error('No measured file is available for this variant.');
      return { inventories, file: { ...file } };
    }
    if (action.operation !== 'page') return { inventories };
    const inventory = this.owned(project, action.inventoryId);
    if (
      this.summary(inventory).status !== 'ready' ||
      inventory.summary.generation !== action.generation
    )
      throw new Error('Inventory generation is unavailable. Refresh this context.');
    const entries: ExplorerEntry[] = [];
    let bytes = 0;
    for (const entry of inventory.entries.slice(
      action.offset,
      action.offset + MAX_ASSET_PAGE_ENTRIES,
    )) {
      const size = Buffer.byteLength(JSON.stringify(entry));
      if (bytes + size > MAX_ASSET_PAGE_BYTES) break;
      entries.push(entry);
      bytes += size;
    }
    const nextOffset = action.offset + entries.length;
    return {
      inventories,
      page: {
        inventoryId: inventory.summary.id,
        generation: inventory.summary.generation,
        entries,
        total: inventory.entries.length,
        ...(nextOffset < inventory.entries.length ? { nextOffset } : {}),
      },
    };
  }
  runtimeTargets(): Target[] {
    return [...this.inventories.values()].flatMap((inventory) => {
      const target = inventory.target;
      const project = target && this.projects.get(target.workspaceId);
      return target &&
        project &&
        this.targets.get(target.id) === target &&
        inventory.summary.source === 'runtime-registration' &&
        inventory.summary.status === 'ready' &&
        inventory.token === project.token &&
        inventory.root === project.root
        ? [target]
        : [];
    });
  }
  register(target: Target, registryId: string): void {
    this.disconnect(target.id);
    const project = this.project(target.workspaceId);
    const id = randomUUID();
    this.retain({
      token: project.token,
      root: project.root,
      target,
      sequence: -1,
      entries: [],
      summary: {
        id,
        version: 1,
        workspaceId: project.workspaceId,
        generation: randomUUID(),
        source: 'runtime-registration',
        coverage: 'app-registered-subset',
        status: 'ready',
        entryCount: 0,
        capturedAt: Date.now(),
        adapter: 'explicit-registration-v1',
        targetId: target.id,
        runtimeInstanceId: target.runtimeInstanceId,
        registryId,
      },
    });
  }
  private requireGeneration(inventory: Inventory, generation: string): void {
    if (this.summary(inventory).status !== 'ready' || inventory.summary.generation !== generation)
      throw new Error('Inventory generation is unavailable. Refresh this context.');
  }
  private measure(
    project: Project,
    action: Extract<ExplorerAction, { operation: 'measure' }>,
  ): void {
    const inventory = this.owned(project, action.inventoryId);
    this.requireGeneration(inventory, action.generation);
    if (this.jobs.has(action.inventoryId) || this.jobs.size >= 2)
      throw new Error('An asset request is already running.');
    const controller = new AbortController();
    inventory.summary.generation = randomUUID();
    const generation = inventory.summary.generation;
    delete inventory.files;
    inventory.summary.measurement = {
      status: 'running',
      measuredFiles: 0,
      unavailableFiles: 0,
      readBytes: 0,
    };
    this.jobs.set(action.inventoryId, controller);
    const current = (): boolean =>
      !controller.signal.aborted &&
      this.projects.get(project.workspaceId) === project &&
      this.inventories.get(action.inventoryId) === inventory &&
      inventory.summary.generation === generation &&
      this.summary(inventory).status === 'ready';
    const entries = inventory.entries.map((entry) => ({
      ...entry,
      variants: entry.variants.map((variant) => ({
        scale: variant.scale,
        ...(variant.pathHint ? { pathHint: variant.pathHint } : {}),
      })),
      byteBasis: 'unavailable' as const,
      measuredBytes: undefined,
    }));
    inventory.entries = entries;
    void measureInventory(
      project,
      entries,
      AbortSignal.any([controller.signal, AbortSignal.timeout(30000)]),
    )
      .then((measured) => {
        if (!current()) return;
        inventory.entries = measured.entries;
        inventory.files = measured.files;
        inventory.summary.measurement = {
          status: 'ready',
          measuredFiles: measured.measuredFiles,
          unavailableFiles: measured.unavailableFiles,
          readBytes: measured.readBytes,
        };
        inventory.summary.generation = randomUUID();
      })
      .catch(() => {
        if (current())
          inventory.summary.measurement = {
            status: 'error',
            measuredFiles: 0,
            unavailableFiles: 0,
            readBytes: 0,
            reason: 'Asset measurement failed or exceeded its deadline.',
          };
      })
      .finally(() => this.jobs.delete(action.inventoryId));
  }
  receive(target: Target, input: unknown): number {
    const message = assetRegistrationMessageSchema.parse(input);
    const inventory = [...this.inventories.values()].find(
      (entry) =>
        entry.target === target &&
        entry.summary.source === 'runtime-registration' &&
        entry.summary.registryId === message.registryId,
    );
    if (
      !inventory ||
      this.summary(inventory).status !== 'ready' ||
      message.sequence !== inventory.sequence + 1
    )
      throw new Error('Asset registration owner or sequence is stale.');
    const entries = new Map(inventory.entries.map((entry) => [entry.id, entry]));
    for (const asset of message.entries)
      entries.set(
        asset.id,
        explorerEntrySchema.parse({
          id: asset.id,
          name: asset.name + '.' + asset.type,
          extension: asset.type.toLowerCase(),
          kind: assetKind(asset.type.toLowerCase()),
          variants: asset.scales.map((scale) => ({ scale })),
          ...(asset.width === undefined ? {} : { width: asset.width }),
          ...(asset.height === undefined ? {} : { height: asset.height }),
          observation: 'registered-not-visibility',
          byteBasis: 'unavailable',
        }),
      );
    const next = [...entries.values()];
    if (
      next.length > MAX_ASSET_ENTRIES ||
      Buffer.byteLength(JSON.stringify(next)) > MAX_ASSET_INVENTORY_BYTES
    ) {
      inventory.summary.status = 'error';
      inventory.summary.error = 'Runtime asset registry exceeds its inventory quota.';
      throw new Error(inventory.summary.error);
    }
    inventory.entries = next;
    delete inventory.files;
    delete inventory.summary.measurement;
    inventory.sequence = message.sequence;
    inventory.summary.entryCount = next.length;
    inventory.summary.capturedAt = Date.now();
    inventory.summary.generation = randomUUID();
    return message.sequence;
  }
  disconnect(targetId: string): void {
    for (const inventory of this.inventories.values())
      if (
        inventory.summary.source === 'runtime-registration' &&
        inventory.summary.targetId === targetId &&
        inventory.summary.status === 'ready'
      )
        inventory.summary.status = 'disconnected';
  }
  removeWorkspace(workspaceId: string): void {
    for (const [id, inventory] of this.inventories)
      if (inventory.summary.workspaceId === workspaceId) {
        this.cancel(inventory);
        this.inventories.delete(id);
      }
  }
  removeMetro(workspaceId: string, endpoint: string): void {
    for (const inventory of this.inventories.values())
      if (
        inventory.summary.workspaceId === workspaceId &&
        inventory.summary.source === 'metro-graph' &&
        metroEndpointKey(inventory.summary.endpoint) === metroEndpointKey(endpoint)
      )
        this.cancel(inventory);
  }
  close(): void {
    for (const controller of this.jobs.values()) controller.abort();
    this.inventories.clear();
  }
  private collect(
    project: Project,
    action: Extract<ExplorerAction, { operation: 'collect' }>,
  ): void {
    const endpoint = normalizeMetroEndpoint(action.endpoint);
    assertMetroOwnership(this.projects.values(), project.workspaceId, endpoint);
    if (
      !project.metroEndpoints.some(
        (saved) => metroEndpointKey(saved) === metroEndpointKey(endpoint),
      )
    )
      throw new Error('Register this Metro endpoint with the selected workspace first.');
    const url = metroInventoryUrl(endpoint, action.entry, action.platform);
    if (this.jobs.size >= 2) throw new Error('Two asset inventory requests are already running.');
    for (const inventory of this.inventories.values())
      if (
        inventory.summary.workspaceId === project.workspaceId &&
        inventory.summary.source === 'metro-graph' &&
        inventory.summary.endpoint === endpoint &&
        inventory.summary.entry === action.entry &&
        inventory.summary.platform === action.platform
      )
        this.cancel(inventory);
    const id = randomUUID();
    const inventory: Inventory = {
      token: project.token,
      root: project.root,
      sequence: -1,
      entries: [],
      summary: {
        id,
        version: 1,
        workspaceId: project.workspaceId,
        generation: randomUUID(),
        source: 'metro-graph',
        coverage: 'entry-platform-graph',
        status: 'loading',
        entryCount: 0,
        capturedAt: Date.now(),
        endpoint,
        entry: action.entry,
        platform: action.platform,
        adapter: 'metro-assets-json-v1',
      },
    };
    const controller = new AbortController();
    this.retain(inventory);
    this.jobs.set(id, controller);
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(120000)]);
    void routedInventoryUrl(project, url)
      .then((routed) => collectMetroAssets(routed, signal))
      .then((entries) => {
        if (!this.current(project, inventory, controller)) return;
        if (Buffer.byteLength(JSON.stringify(entries)) > MAX_ASSET_INVENTORY_BYTES)
          throw new Error('Normalized asset inventory exceeds 1 MiB.');
        inventory.entries = entries;
        inventory.summary.entryCount = entries.length;
        inventory.summary.status = 'ready';
        inventory.summary.capturedAt = Date.now();
      })
      .catch((error: unknown) => {
        if (!this.current(project, inventory, controller)) return;
        inventory.summary.status = 'error';
        inventory.summary.error =
          error instanceof Error ? error.message.slice(0, 512) : 'Asset graph collection failed.';
      })
      .finally(() => this.jobs.delete(id));
  }
  private current(project: Project, inventory: Inventory, controller: AbortController): boolean {
    return (
      !controller.signal.aborted &&
      this.projects.get(project.workspaceId) === project &&
      this.inventories.get(inventory.summary.id) === inventory &&
      inventory.summary.status === 'loading' &&
      this.endpointOwned(inventory, project)
    );
  }
  private project(workspaceId: string): Project {
    const project = this.projects.get(workspaceId);
    if (!project) throw new Error('Select a registered workspace.');
    return project;
  }
  private owned(project: Project, id: string): Inventory {
    const inventory = this.inventories.get(id);
    if (!inventory || !this.sameWorkspace(inventory, project))
      throw new Error('Inventory is unavailable in this workspace.');
    return inventory;
  }
  private sameWorkspace(inventory: Inventory, project: Project): boolean {
    return (
      inventory.summary.workspaceId === project.workspaceId &&
      inventory.token === project.token &&
      inventory.root === project.root
    );
  }
  private endpointOwned(inventory: Inventory, project: Project): boolean {
    const summary = inventory.summary;
    return (
      summary.source !== 'metro-graph' ||
      project.metroEndpoints.some(
        (endpoint) => metroEndpointKey(endpoint) === metroEndpointKey(summary.endpoint),
      )
    );
  }
  private summary(inventory: Inventory): ExplorerSummary {
    const target = inventory.target;
    const project = this.projects.get(inventory.summary.workspaceId);
    if (
      !project ||
      !this.sameWorkspace(inventory, project) ||
      !this.endpointOwned(inventory, project) ||
      (target &&
        inventory.summary.source === 'runtime-registration' &&
        (this.targets.get(target.id) !== target ||
          target.status !== 'connected' ||
          target.runtimeInstanceId !== inventory.summary.runtimeInstanceId))
    )
      return { ...inventory.summary, status: 'disconnected' };
    return { ...inventory.summary };
  }
  private cancel(inventory: Inventory): void {
    this.jobs.get(inventory.summary.id)?.abort();
    inventory.entries = [];
    delete inventory.files;
    if (inventory.summary.measurement?.status === 'running')
      inventory.summary.measurement.status = 'cancelled';
    inventory.summary.entryCount = 0;
    inventory.summary.status = 'cancelled';
  }
  private retain(inventory: Inventory): void {
    while (this.inventories.size >= MAX_ASSET_INVENTORIES) {
      const oldest = this.inventories.keys().next().value;
      if (!oldest) break;
      const previous = this.inventories.get(oldest);
      if (previous) this.cancel(previous);
      this.inventories.delete(oldest);
    }
    this.inventories.set(inventory.summary.id, inventory);
  }
}

// An Expo Router app's bundle graph reaches its screens (and their assets) only when Metro is
// told where the routes live, the way Expo's own bundle URL does.
async function routedInventoryUrl(project: Project, url: URL): Promise<URL> {
  if (project.expoVersion === undefined) return url;
  const routerRoot = await expoRouterRoot(project.root);
  if (!routerRoot) return url;
  const routed = new URL(url);
  routed.searchParams.set('transform.routerRoot', routerRoot);
  return routed;
}
