import { InspectorRegistry } from './inspector';
import { mergeMetroServers } from './metro-servers';
import type { MetroScan } from './metro-scan';
import { PluginControl } from './plugin-control';
import { RenderRegistry } from './renders';
import { pluginPayloadSchema, renderEventSchema } from '@bkb/protocol/diagnostics';
import { updateNetworkCapability } from './network-capability';
import { EventBuffer } from './event-buffer';
import type { WebSocket } from 'ws';
import type {
  LanPairingSession,
  LanInterface,
  AppBuildState,
  MetroProcessState,
  PairingFileState,
  RuntimeDrops,
} from '@bkb/protocol';
import { buildIdentityRegistry } from './identity-registry';
import { ImageRegistry } from './images/registry';
import { AssetExplorer } from './assets/explorer';
import { StorageRegistry } from './storage';
import { randomUUID } from 'node:crypto';
import type {
  AgentSnapshot,
  Device,
  LogEvent,
  Project,
  Target,
  NativeSession,
  MetroOutput,
  EventScope,
} from '@bkb/protocol';
import { PROTOCOL_VERSION, captureLayer } from '@bkb/protocol';
import type { CaptureLayer } from '@bkb/protocol';
import { redactPayload, redactText, redactTags } from './redact';

export class SessionStore {
  readonly sdkOwners = new Map<string, WebSocket>();
  lanPairings: LanPairingSession[] = [];
  lanInterfaces: LanInterface[] = [];
  readonly reloadPeers = new Map<
    string,
    { target: Target; project: Project; send: (message: unknown) => void }
  >();
  readonly reloadReplies = new Map<
    string,
    { target: Target; receive: (message: unknown) => void }
  >();
  readonly images = new ImageRegistry();
  readonly projects = new Map<string, Project>();
  readonly targets = new Map<string, Target>();
  readonly renders = new RenderRegistry(this.targets, this.projects);
  readonly pluginControl = new PluginControl(this.targets, this.projects);
  readonly inspector = new InspectorRegistry(this.projects, this.targets, () => this.devices);
  readonly assetExplorer = new AssetExplorer(this.projects, this.targets);
  readonly storage = new StorageRegistry(this.projects, this.targets);
  readonly nativePeers = new Map<
    string,
    { target: Target; project: Project; send: (message: unknown) => void }
  >();
  nativeLogs: NativeSession[] = [];
  metroOutputs: MetroOutput[] = [];
  devices: Device[] = [];
  readonly pairingFiles = new Map<string, PairingFileState>();
  readonly metroProcesses = new Map<string, MetroProcessState>();
  // The last Metro port scan, and ports whose Metro ignored SIGTERM (offer Force stop).
  metroScan: MetroScan | undefined;
  readonly metroStalled = new Set<number>();
  readonly appBuilds = new Map<string, AppBuildState>();
  tools: { adb?: string; xcrun?: string } = {};
  endpoint = '';
  private readonly buffer: EventBuffer;
  private notices: string[] = [];
  // Layers whose incoming events are dropped on purpose (the Pause button). Key: workspace:layer.
  private readonly paused = new Map<string, { workspaceId: string; layer: CaptureLayer }>();
  /** Called after an event is stored so the desktop can refresh without waiting for its poll. */
  onEvents: () => void = () => undefined;

  constructor(clock?: () => number) {
    this.buffer = new EventBuffer(clock);
  }

  setCapturePaused(workspaceId: string, layer: CaptureLayer, paused: boolean): void {
    const key = `${workspaceId}:${layer}`;
    if (paused) this.paused.set(key, { workspaceId, layer });
    else this.paused.delete(key);
  }

  // What each app reports having thrown away before sending. The latest report wins: the count
  // only grows while the app runs.
  private readonly clientDrops = new Map<string, RuntimeDrops>();

  recordClientDrops(
    target: Target,
    dropped: { total: number; plugins?: RuntimeDrops['plugins'] },
  ): void {
    this.clientDrops.set(target.id, {
      workspaceId: target.workspaceId,
      targetId: target.id,
      runtimeInstanceId: target.runtimeInstanceId,
      total: dropped.total,
      ...(dropped.plugins ? { plugins: dropped.plugins } : {}),
    });
  }

  forgetClientDrops(targetId: string): void {
    this.clientDrops.delete(targetId);
  }

  addEvent(event: LogEvent): void {
    const layer = captureLayer(event);
    if (layer && this.paused.has(`${event.workspaceId}:${layer}`)) return;
    if (event.channel === 'bkb.renders' && !renderEventSchema.safeParse(event.payload).success)
      return;
    const payloadSchema = pluginPayloadSchema(event.channel);
    if (payloadSchema && !payloadSchema.safeParse(event.payload).success) return;
    const project = this.projects.get(event.workspaceId);
    const target = this.targets.get(event.targetId);
    if (
      !project ||
      project.id !== event.projectId ||
      !target ||
      target.workspaceId !== event.workspaceId ||
      target.projectId !== event.projectId ||
      target.runtimeInstanceId !== event.runtimeInstanceId
    )
      return;
    const safeEvent = {
      ...event,
      ...(event.metroEndpoint
        ? {}
        : this.targets.get(event.targetId)?.metroEndpoint
          ? { metroEndpoint: this.targets.get(event.targetId)?.metroEndpoint }
          : {}),
      name: redactText(event.name).slice(0, 512) || 'Event',
      channel: redactText(event.channel).slice(0, 128) || 'console',
      ...(event.deviceId
        ? {}
        : this.targets.get(event.targetId)?.binding
          ? { deviceId: this.targets.get(event.targetId)?.binding?.deviceId }
          : {}),
      payload: redactPayload(event.payload),
      tags: redactTags(event.tags),
    };
    if (this.buffer.add(safeEvent)) {
      updateNetworkCapability(safeEvent, target);
      this.onEvents();
    }
  }

  notice(message: string): void {
    if (this.notices.includes(message)) return;
    this.notices = [...this.notices.slice(-19), message];
  }

  removeProject(workspaceId: string): void {
    this.pairingFiles.delete(workspaceId);
    this.renders.removeWorkspace(workspaceId);
    this.storage.removeWorkspace(workspaceId);
    this.assetExplorer.removeWorkspace(workspaceId);
    this.images.removeWorkspace(workspaceId);
    this.projects.delete(workspaceId);
    for (const layer of ['console', 'network'] as const)
      this.paused.delete(`${workspaceId}:${layer}`);
    this.buffer.removeWorkspace(workspaceId);
    for (const [id, target] of this.targets) {
      if (target.workspaceId === workspaceId) {
        this.renders.disconnect(id);
        this.pluginControl.disconnect(id);
        this.forgetClientDrops(id);
        this.inspector.disconnect(id);
        this.nativePeers.delete(id);
        this.reloadPeers.delete(id);
        this.targets.delete(id);
      }
    }
  }

  snapshot(): AgentSnapshot {
    const retained = this.buffer.snapshot();
    const registry = buildIdentityRegistry({
      projects: this.projects,
      targets: this.targets,
      devices: this.devices,
      nativeLogs: this.nativeLogs,
      nativePeers: this.nativePeers,
      reloadPeers: this.reloadPeers,
      images: this.images.snapshot(),
      storage: this.storage.snapshot(),
      assetRegistrations: this.assetExplorer.runtimeTargets(),
    });
    return {
      capturePaused: [...this.paused.values()],
      clientDrops: [...this.clientDrops.values()],
      renders: this.renders.snapshot(),
      registry,
      lanPairings: this.lanPairings,
      lanInterfaces: this.lanInterfaces,
      protocolVersion: PROTOCOL_VERSION,
      status: 'ready',
      endpoint: this.endpoint,
      projects: [...this.projects.values()],
      devices: this.devices,
      targets: registry.runtimes.flatMap((identity) => {
        const target = this.targets.get(identity.targetId);
        if (!target) return [];
        const projected = { ...target, capabilities: identity.capabilities };
        if (identity.native.status !== 'verified') {
          delete projected.binding;
          delete projected.deviceId;
        }
        return [projected];
      }),
      events: retained.events,
      eventRetention: retained.retention,
      notices: [...this.notices],
      droppedEvents: retained.droppedEvents,
      images: this.images.snapshot(),
      nativeLogs: this.nativeLogs.map((session) => ({ ...session })),
      metroOutputs: this.metroOutputs.map((output) => ({ ...output })),
      pairingFiles: [...this.pairingFiles.values()],
      metroProcesses: [...this.metroProcesses.values()],
      metroServers: mergeMetroServers({
        projects: [...this.projects.values()],
        processes: [...this.metroProcesses.values()],
        reservations: new Map(
          [...this.pairingFiles.entries()].flatMap(([workspaceId, state]) =>
            state.metroPort ? [[workspaceId, state.metroPort] as const] : [],
          ),
        ),
        scan: this.metroScan,
        stalledPorts: this.metroStalled,
        targets: [...this.targets.values()],
        devices: this.devices,
      }),
      appBuilds: [...this.appBuilds.values()],
      tools: { ...this.tools },
    };
  }

  clearEvents(scope: EventScope): void {
    this.buffer.clear(scope);
  }

  runtimeLog(
    target: Target,
    name: string,
    payload: LogEvent['payload'],
    level: LogEvent['level'],
  ): void {
    this.addEvent({
      eventId: randomUUID(),
      sequence: 0,
      timestamp: Date.now(),
      channel: 'console',
      name,
      kind: 'log',
      level,
      payload,
      tags: {},
      projectId: target.projectId,
      workspaceId: target.workspaceId,
      targetId: target.id,
      runtimeInstanceId: target.runtimeInstanceId,
      source: 'runtime',
    });
  }
}
