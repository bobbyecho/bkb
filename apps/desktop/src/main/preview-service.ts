import { randomUUID } from 'node:crypto';
import type {
  AgentSnapshot,
  PreviewRequest,
  PreviewFrame,
  NativeBinding,
  Device,
} from '@bkb/protocol';
import { captureScreen, previewProcessValid } from './preview-capture';
interface PreviewSession {
  id: string;
  request: PreviewRequest;
  root: string;
  token: string;
  binding: NativeBinding;
  device: Device;
  controller: AbortController;
  sequence: number;
  busy: boolean;
  nextFrameAt: number;
  lease: ReturnType<typeof setTimeout>;
}
export class PreviewService {
  private session: PreviewSession | undefined;
  private generation = 0;
  private capturing = false;
  constructor(
    private readonly snapshot: () => Promise<AgentSnapshot>,
    private readonly platform = { capture: captureScreen, valid: previewProcessValid },
  ) {}
  async start(request: PreviewRequest): Promise<string> {
    this.close();
    const generation = this.generation;
    const state = await this.snapshot();
    const { project, device, binding } = currentPreview(state, request);
    if (generation !== this.generation) throw new Error('Preview selection changed. Start again.');
    const id = randomUUID();
    this.session = {
      id,
      request: { ...request },
      root: project.root,
      token: project.token,
      binding: { ...binding },
      device: { ...device },
      controller: new AbortController(),
      sequence: 0,
      busy: false,
      nextFrameAt: 0,
      lease: setTimeout(() => this.stop(id), 15000),
    };
    return id;
  }
  async frame(id: string): Promise<PreviewFrame> {
    const session = this.session;
    if (!session || session.id !== id) throw new Error('Preview stopped. Start preview again.');
    if (this.capturing || session.busy || Date.now() < session.nextFrameAt)
      throw new Error('A preview frame is already pending or was requested too soon.');
    session.busy = true;
    this.capturing = true;
    clearTimeout(session.lease);
    session.lease = setTimeout(() => this.stop(id), 15000);
    const signal = AbortSignal.any([session.controller.signal, AbortSignal.timeout(12000)]);
    try {
      await this.validate(session, signal);
      const screen = await this.platform.capture(session.device, signal);
      await this.validate(session, signal);
      session.nextFrameAt = Date.now() + 750;
      return { ...screen, sessionId: id, sequence: ++session.sequence, capturedAt: Date.now() };
    } catch (error) {
      this.stop(id);
      throw error;
    } finally {
      session.busy = false;
      this.capturing = false;
    }
  }
  private async validate(session: PreviewSession, signal: AbortSignal): Promise<void> {
    const { project, binding } = currentPreview(await this.snapshot(), session.request);
    if (
      this.session !== session ||
      signal.aborted ||
      project.root !== session.root ||
      project.token !== session.token ||
      binding.pid !== session.binding.pid ||
      binding.identity !== session.binding.identity ||
      !(await this.platform.valid(session.binding, signal)) ||
      this.session !== session ||
      signal.aborted
    )
      throw new Error(
        'Device, process or runtime changed. Verify binding and start preview again.',
      );
    const latest = currentPreview(await this.snapshot(), session.request);
    if (
      latest.project.root !== session.root ||
      latest.project.token !== session.token ||
      latest.binding.pid !== session.binding.pid ||
      latest.binding.identity !== session.binding.identity
    )
      throw new Error('Preview ownership changed. Start again.');
    if (this.session !== session || signal.aborted) throw new Error('Preview stopped.');
  }
  stop(id: string): void {
    if (this.session?.id === id) this.close();
  }
  close(): void {
    this.generation++;
    const session = this.session;
    this.session = undefined;
    if (!session) return;
    clearTimeout(session.lease);
    session.controller.abort();
  }
}
export function currentPreview(snapshot: AgentSnapshot, request: PreviewRequest) {
  const project = snapshot.projects.find((project) => project.workspaceId === request.workspaceId);
  const target = snapshot.targets.find((target) => target.id === request.targetId);
  const device = snapshot.devices.find((device) => device.id === request.deviceId);
  const binding = target?.binding;
  if (
    !project ||
    target?.workspaceId !== project.workspaceId ||
    target.status !== 'connected' ||
    target.runtimeInstanceId !== request.runtimeInstanceId ||
    device?.status !== 'connected' ||
    binding?.id !== request.bindingId ||
    binding.deviceId !== device.id ||
    binding.appId !== target.appId ||
    binding.platform !== device.platform
  )
    throw new Error('Choose one connected runtime and its verified device binding.');
  if (device.platform === 'ios' && device.kind !== 'simulator')
    throw new Error('Physical iOS preview is not supported. Select a booted Apple Simulator.');
  return { project, target, device, binding };
}
