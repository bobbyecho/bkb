import { InspectorNavigation, assertSourceOwner } from './inspector-navigation';
import type { InspectorResult } from '@bkb/protocol';
import { randomUUID } from 'node:crypto';
import { inspectorGeometrySchema, inspectorSelectionSchema } from '@bkb/protocol';
import type {
  AgentSnapshot,
  PreviewRequest,
  InspectorAction,
  InspectorGeometry,
  InspectorSelection,
  InspectionFrame,
  InspectionPoint,
} from '@bkb/protocol';
import type { PreviewService } from './preview-service';
import { previewProcessValid } from './preview-capture';
import { currentPreview } from './preview-service';
import { assertInspectorCapture, inspectorOrigin, inspectorPoint } from './inspector-geometry';
import type { ScreenOrigin } from './inspector-geometry';
import { normalizeInspectionFrame } from './inspector-image';
interface Inspection {
  result: InspectionFrame;
  scope: PreviewRequest;
  root: string;
  token: string;
  instanceId: string;
  geometry: InspectorGeometry;
  origin: ScreenOrigin;
  controller: AbortController;
  lease: ReturnType<typeof setTimeout>;
}
const LIVE_LEASE_MS = 10 * 60 * 1000;

export interface LiveHover {
  name: string;
  bounds: { x: number; y: number; width: number; height: number };
}

export class InspectorService {
  private owner: Inspection | undefined;
  private hovering = false;
  private generation = 0;
  private busy = false;
  private preparing: AbortController | undefined;
  private captureId: string | undefined;
  constructor(
    private readonly snapshot: () => Promise<AgentSnapshot>,
    private readonly command: (
      request: InspectorAction,
    ) => Promise<InspectorGeometry | InspectorSelection>,
    private readonly preview: Pick<PreviewService, 'start' | 'frame' | 'stop'>,
    private readonly origin = inspectorOrigin,
    private readonly valid = previewProcessValid,
    private readonly navigation = new InspectorNavigation(() =>
      Promise.reject(new Error('Editor preferences unavailable.')),
    ),
    private readonly normalize = normalizeInspectionFrame,
  ) {}
  async prepare(scope: PreviewRequest): Promise<InspectionFrame> {
    if (this.busy) throw new Error('Inspector operation already pending.');
    this.close();
    this.busy = true;
    const generation = this.generation;
    const controller = new AbortController();
    this.preparing = controller;
    try {
      const { project, target, binding } = currentPreview(await this.snapshot(), scope);
      const root = project.root;
      const token = project.token;
      const instanceId = target.inspectorInstanceId;
      if (!instanceId)
        throw new Error(
          'Configure the optional SDK inspector before creating this runtime logger.',
        );
      const geometry = inspectorGeometrySchema.parse(
        await this.command({ scope, instanceId, command: { operation: 'measure' } }),
      );
      const origin = await this.origin(
        binding,
        AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
      );
      if (generation !== this.generation || controller.signal.aborted)
        throw new Error('Inspection cancelled.');
      const sessionId = await this.preview.start(scope);
      this.captureId = sessionId;
      const captured = await this.preview.frame(sessionId);
      this.preview.stop(sessionId);
      const frame = await this.normalize(captured, geometry, binding.platform, controller.signal);
      const latest = inspectorGeometrySchema.parse(
        await this.command({ scope, instanceId, command: { operation: 'measure' } }),
      );
      if (JSON.stringify(latest) !== JSON.stringify(geometry) || generation !== this.generation)
        throw new Error('Inspector geometry or selection changed. Capture again.');
      assertInspectorCapture(frame, latest, binding.platform);
      const current = currentPreview(await this.snapshot(), scope);
      if (current.project.root !== root || current.project.token !== token)
        throw new Error('Workspace registration changed.');
      const result = { id: randomUUID(), frame, expiresAt: Date.now() + 15000 };
      this.owner = {
        result,
        scope: { ...scope },
        root,
        token,
        instanceId,
        geometry,
        origin,
        controller,
        lease: setTimeout(() => this.close(), 15000),
      };
      return result;
    } finally {
      if (this.captureId) this.preview.stop(this.captureId);
      this.captureId = undefined;
      this.preparing = undefined;
      this.busy = false;
    }
  }
  // Live inspection: validate ownership and read origin/geometry once, then answer
  // hovers with the renderer hit test only. Explicit selection keeps full validation.
  async startLive(scope: PreviewRequest): Promise<{ id: string; width: number; height: number }> {
    if (this.busy) throw new Error('Inspector operation already pending.');
    this.close();
    this.busy = true;
    const generation = this.generation;
    const controller = new AbortController();
    try {
      const { project, target, binding } = currentPreview(await this.snapshot(), scope);
      const instanceId = target.inspectorInstanceId;
      if (!instanceId)
        throw new Error(
          'This app has no BKB element inspector. Call startBkb first in the app entry file.',
        );
      const geometry = inspectorGeometrySchema.parse(
        await this.command({ scope, instanceId, command: { operation: 'measure' } }),
      );
      const origin = await this.origin(
        binding,
        AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
      );
      if (generation !== this.generation) throw new Error('Inspection cancelled.');
      const width = Math.round(geometry.screen.width * geometry.pixelRatio);
      const height = Math.round(geometry.screen.height * geometry.pixelRatio);
      const frame = { sessionId: randomUUID(), sequence: 1, capturedAt: Date.now(), width, height };
      const result = {
        id: randomUUID(),
        frame: { ...frame, image: 'data:image/png;base64,' },
        expiresAt: Date.now() + LIVE_LEASE_MS,
      };
      this.owner = {
        result,
        scope: { ...scope },
        root: project.root,
        token: project.token,
        instanceId,
        geometry,
        origin,
        controller,
        lease: setTimeout(() => this.close(), LIVE_LEASE_MS),
      };
      return { id: result.id, width, height };
    } finally {
      this.busy = false;
    }
  }
  async hover(point: InspectionPoint): Promise<LiveHover | null> {
    if (this.busy || this.hovering) return null;
    const owner = this.current(point.id);
    this.hovering = true;
    try {
      const { frame } = owner.result;
      const { geometry, origin } = owner;
      const mapped = inspectorPoint(frame, geometry, origin, point.x, point.y);
      const selection = inspectorSelectionSchema.parse(
        await this.command({
          scope: owner.scope,
          instanceId: owner.instanceId,
          command: { operation: 'inspect', ...mapped },
        }),
      );
      const box = selection.frame;
      const toX = (value: number): number =>
        ((value + geometry.root.pageX) * geometry.pixelRatio + origin.x) / frame.width;
      const toY = (value: number): number =>
        ((value + geometry.root.pageY) * geometry.pixelRatio + origin.y) / frame.height;
      return {
        name: selection.hierarchy[selection.selectedIndex]?.name ?? 'Component',
        bounds: {
          x: toX(box.left),
          y: toY(box.top),
          width: toX(box.left + box.width) - toX(box.left),
          height: toY(box.top + box.height) - toY(box.top),
        },
      };
    } catch {
      return null;
    } finally {
      this.hovering = false;
    }
  }
  async select(point: InspectionPoint): Promise<InspectorResult> {
    if (this.busy) throw new Error('Inspector operation already pending.');
    const owner = this.current(point.id);
    this.navigation.clear();
    this.busy = true;
    try {
      const selection = await this.readSelection(owner, point);
      const snapshot = await this.snapshot();
      const { project } = currentPreview(snapshot, owner.scope);
      const navigation = await this.navigation.remember(snapshot, project, point, selection);
      await this.verifyOwner(owner);
      return { ...selection, navigation };
    } finally {
      this.busy = false;
    }
  }
  private current(id: string): Inspection {
    const owner = this.owner;
    if (!owner || owner.result.id !== id || owner.result.expiresAt < Date.now())
      throw new Error('Inspection frame expired. Capture a new frame.');
    return owner;
  }
  private async readSelection(
    owner: Inspection,
    point: InspectionPoint,
  ): Promise<InspectorSelection> {
    const { project, binding } = currentPreview(await this.snapshot(), owner.scope);
    if (project.root !== owner.root || project.token !== owner.token)
      throw new Error('Workspace registration changed.');
    const signal = AbortSignal.any([owner.controller.signal, AbortSignal.timeout(8000)]);
    const origin = await this.origin(binding, signal);
    const geometry = inspectorGeometrySchema.parse(
      await this.command({
        scope: owner.scope,
        instanceId: owner.instanceId,
        command: { operation: 'measure' },
      }),
    );
    if (
      JSON.stringify(origin) !== JSON.stringify(owner.origin) ||
      JSON.stringify(geometry) !== JSON.stringify(owner.geometry)
    )
      throw new Error('Screen or root geometry changed. Capture a new frame.');
    const mapped = inspectorPoint(owner.result.frame, geometry, origin, point.x, point.y);
    const selection = inspectorSelectionSchema.parse(
      await this.command({
        scope: owner.scope,
        instanceId: owner.instanceId,
        command: {
          operation: 'inspect',
          ...mapped,
          ...(point.index === undefined ? {} : { index: point.index }),
        },
      }),
    );
    const after = inspectorGeometrySchema.parse(
      await this.command({
        scope: owner.scope,
        instanceId: owner.instanceId,
        command: { operation: 'measure' },
      }),
    );
    if (
      JSON.stringify(after) !== JSON.stringify(owner.geometry) ||
      !(await this.valid(binding, signal))
    )
      throw new Error('Native process or geometry changed during inspection. Capture again.');
    const bounds = selection.frame;
    if (
      mapped.x < bounds.left ||
      mapped.y < bounds.top ||
      mapped.x > bounds.left + bounds.width ||
      mapped.y > bounds.top + bounds.height
    )
      throw new Error('The renderer returned an element outside the selected point.');
    const latest = currentPreview(await this.snapshot(), owner.scope);
    if (latest.project.root !== owner.root || latest.project.token !== owner.token)
      throw new Error('Workspace registration changed.');
    if (this.owner !== owner || signal.aborted || Date.now() > owner.result.expiresAt)
      throw new Error('Inspector selection changed or expired. Capture again.');
    return selection;
  }
  async openSource(id: string): Promise<void> {
    if (this.busy) throw new Error('Inspector operation already pending.');
    const owner = this.owner;
    if (!owner) throw new Error('Inspection frame expired. Capture a new frame.');
    this.busy = true;
    try {
      await this.navigation.open(
        id,
        (point) => this.readSelection(this.current(point.id), point),
        (file) => this.verifyOwner(owner, file),
      );
    } finally {
      this.busy = false;
    }
  }
  private async verifyOwner(owner: Inspection, file?: string): Promise<void> {
    const snapshot = await this.snapshot();
    const { project } = currentPreview(snapshot, owner.scope);
    if (
      this.owner !== owner ||
      this.current(owner.result.id) !== owner ||
      project.root !== owner.root ||
      project.token !== owner.token
    )
      throw new Error('Inspector ownership changed. Capture again.');
    if (file) assertSourceOwner(snapshot, project, file);
  }
  close(): void {
    this.navigation.clear();
    this.generation++;
    this.preparing?.abort();
    if (this.captureId) this.preview.stop(this.captureId);
    this.owner?.controller.abort();
    clearTimeout(this.owner?.lease);
    this.owner = undefined;
  }
}
