import { randomUUID } from 'node:crypto';
import type { NativeAction, NativeBinding, NativeSession, Target, Project } from '@bkb/protocol';
import type { SessionStore } from '../store';
import {
  inspectNativeProcess,
  validNativeProcess,
  streamNative,
  parseNativeLine,
} from './platform';
import type { NativeRecord } from './types';
const defaultPlatform = {
  inspect: inspectNativeProcess,
  valid: validNativeProcess,
  stream: streamNative,
};
interface Capture {
  target: Target;
  project: Project;
  session: NativeSession;
  binding: NativeBinding;
  nonce: string;
  pending: NativeRecord[];
  busy: boolean;
  barrier: boolean;
  lastProof: number;
  lastChallenge: number;
  stop: () => void;
  timer?: ReturnType<typeof setInterval> | undefined;
  prove?: (() => void) | undefined;
  reject?: ((error: Error) => void) | undefined;
}
export class NativeService {
  private readonly records = new Map<string, Capture>();
  private readonly jobs = new Map<string, AbortController>();
  constructor(
    private readonly store: SessionStore,
    private readonly platform = defaultPlatform,
  ) {}
  async action(action: NativeAction): Promise<void> {
    const target = this.store.targets.get(action.targetId);
    const project = this.store.projects.get(action.workspaceId);
    if (!project || !target || target.workspaceId !== project.workspaceId)
      throw new Error('Select a current runtime in this workspace.');
    if (action.operation === 'stop' || action.operation === 'unbind') {
      this.stop(target.id, action.operation === 'unbind');
      return;
    }
    if (this.jobs.has(target.id)) throw new Error('Native verification is already pending.');
    if (this.jobs.size >= 2) throw new Error('Two native verifications are already pending.');
    const device = this.store.devices.find((device) => device.id === action.deviceId);
    if (!device) throw new Error('Refresh devices and select the application device.');
    const peer = this.store.nativePeers.get(target.id);
    if (
      !peer ||
      peer.target !== target ||
      peer.project !== project ||
      target.status !== 'connected'
    )
      throw new Error('This runtime needs the current SDK native log challenge capability.');
    if (this.records.size >= 8 && !this.records.has(target.id))
      throw new Error('Eight native bindings are retained. Unbind another runtime first.');
    if (
      action.operation === 'start' &&
      [...this.records.values()].filter(
        (record) => record.target.id !== target.id && record.session.status === 'active',
      ).length >= 2
    )
      throw new Error('Two native streams are already active. Stop one first.');
    this.remove(target.id);
    const controller = new AbortController();
    this.jobs.set(target.id, controller);
    try {
      const binding = await this.platform.inspect(
        device,
        target.appId,
        AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]),
      );
      if (
        controller.signal.aborted ||
        this.store.nativePeers.get(target.id) !== peer ||
        this.store.projects.get(project.workspaceId) !== project
      )
        throw new Error('Runtime changed during native verification.');
      if (this.records.size >= 8)
        throw new Error('Native binding capacity reached. Unbind another runtime first.');
      this.assertProcessScope(binding, project, action.operation === 'start');
      const record = this.create(target, project, binding);
      await this.proof(
        record,
        () => peer.send({ type: 'native-binding-challenge', nonce: record.nonce }),
        controller.signal,
      );
      const valid = this.current(record) && (await this.platform.valid(binding));
      if (!valid || !this.current(record))
        throw new Error('Native process changed during verification.');
      this.activate(record, action.operation);
    } catch (error) {
      const record = this.records.get(target.id);
      if (record)
        this.invalidate(
          record,
          error instanceof Error ? error.message : 'Native verification failed.',
        );
      if (controller.signal.aborted) return;
      throw new Error(
        error instanceof Error ? error.message.slice(0, 512) : 'Native verification failed.',
        { cause: error },
      );
    } finally {
      this.jobs.delete(target.id);
    }
  }
  private stop(targetId: string, unbind: boolean): void {
    this.jobs.get(targetId)?.abort();
    const record = this.records.get(targetId);
    if (!record) return;
    record.stop();
    record.pending = [];
    record.session.status = 'idle';
    record.session.reason = 'Native capture stopped; process binding remains monitored.';
    if (unbind) {
      this.revoke(record);
      this.remove(targetId);
    }
    this.publish();
    return;
  }
  private assertProcessScope(binding: NativeBinding, project: Project, starting: boolean): void {
    for (const record of this.records.values()) {
      if (
        !record.session.binding ||
        !this.current(record) ||
        record.binding.deviceId !== binding.deviceId ||
        record.binding.pid !== binding.pid ||
        record.binding.identity !== binding.identity
      )
        continue;
      if (record.project !== project)
        throw new Error(
          'This native process is bound to another workspace. Unbind that workspace before switching ownership.',
        );
      if (starting && record.session.status === 'active')
        throw new Error(
          'Native logs for this process are already captured by another runtime connection. Stop that capture first.',
        );
    }
  }
  private activate(record: Capture, operation: 'start' | 'verify'): void {
    this.assertProcessScope(record.binding, record.project, operation === 'start');
    if (
      operation === 'start' &&
      [...this.records.values()].filter(
        (entry) => entry !== record && entry.session.status === 'active',
      ).length >= 2
    )
      throw new Error('Native stream capacity reached. Stop another stream first.');
    const { target, binding } = record;
    target.binding = binding;
    target.deviceId = binding.deviceId;
    target.capabilities = {
      ...target.capabilities,
      nativeBinding: {
        status: 'available',
        reason: 'One-time SDK challenge observed in this verified application process.',
      },
      nativeLogs: {
        status: binding.platform === 'android' ? 'available' : 'limited',
        reason:
          binding.platform === 'android'
            ? 'PID/birth/boot identity checked; ReactNativeJS labels native JS relay output.'
            : 'Simulator Unified Logging only; excludes stdout/stderr and privately redacted message values.',
      },
    };
    record.session.binding = binding;
    record.session.status = operation === 'start' ? 'active' : 'idle';
    record.session.reason =
      operation === 'start'
        ? 'Capturing native process logs. ReactNativeJS is JS relay output; verification markers are excluded.'
        : 'Device and native process verified. Start Native Logs when needed.';
    if (operation !== 'start') {
      record.stop();
      record.pending = [];
    }
    record.timer = setInterval(() => {
      void this.flush(record);
    }, 1000);
    this.publish();
  }
  private create(target: Target, project: Project, binding: NativeBinding): Capture {
    const record: Capture = {
      target,
      project,
      binding,
      nonce: randomUUID(),
      pending: [],
      busy: false,
      barrier: false,
      lastProof: 0,
      lastChallenge: Date.now(),
      stop: () => undefined,
      session: {
        workspaceId: project.workspaceId,
        targetId: target.id,
        runtimeInstanceId: target.runtimeInstanceId,
        deviceId: binding.deviceId,
        status: 'verifying',
        reason: 'Checking the native log challenge.',
        droppedLines: 0,
      },
    };
    this.records.set(target.id, record);
    this.publish();
    return record;
  }
  private proof(record: Capture, send: () => void, signal: AbortSignal): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      let settled = false;
      let retry: ReturnType<typeof setInterval> | undefined;
      const finish = (error?: Error): void => {
        if (settled) return;
        settled = true;
        clearInterval(retry);
        clearTimeout(timer);
        signal.removeEventListener('abort', aborted);
        record.prove = undefined;
        record.reject = undefined;
        if (error) reject(error);
        else resolve();
      };
      const aborted = (): void => finish(new Error('Native verification cancelled.'));
      const timer = setTimeout(
        () =>
          finish(
            new Error(
              'Native challenge was not observed. Check the device/app, development build and SDK version.',
            ),
          ),
        7000,
      );
      record.prove = () => finish();
      record.reject = (error) => finish(error);
      signal.addEventListener('abort', aborted, { once: true });
      record.stop = this.platform.stream(
        record.binding,
        (line) => this.line(record, line),
        (reason) => {
          record.reject?.(new Error(reason));
          this.invalidate(record, reason);
        },
      );
      const challenge = (): void => {
        if (!this.current(record)) {
          finish(new Error('Runtime changed during native verification.'));
          return;
        }
        try {
          send();
        } catch (error) {
          finish(
            new Error('SDK runtime disconnected during native verification.', { cause: error }),
          );
        }
      };
      if (signal.aborted) aborted();
      else {
        retry = setInterval(challenge, 400);
        challenge();
      }
    });
  }
  private line(record: Capture, line: string): void {
    const event = parseNativeLine(line, record.binding);
    if (!event) {
      if (line && !line.startsWith('---------')) record.session.droppedLines++;
      return;
    }
    if (event.message.includes('BKB_BINDING_V1:' + record.nonce)) {
      record.lastProof = Date.now();
      record.barrier = true;
      record.prove?.();
      return;
    }
    if (!record.barrier || event.message.includes('BKB_BINDING_V1:')) return;
    if (record.pending.length >= 128) {
      record.session.droppedLines++;
      return;
    }
    record.pending.push(event);
  }
  private async flush(record: Capture): Promise<void> {
    if (record.busy || this.records.get(record.target.id) !== record) return;
    record.busy = true;
    try {
      if (
        !this.current(record) ||
        !(await this.platform.valid(record.binding)) ||
        !this.current(record)
      ) {
        this.invalidate(
          record,
          'Device, process or runtime changed. Verify the current runtime again.',
        );
        return;
      }
      if (record.session.status === 'active' && Date.now() - record.lastProof > 7000) {
        this.invalidate(record, 'SDK runtime no longer answers native challenges. Verify again.');
        return;
      }
      if (record.session.status === 'active' && Date.now() - record.lastChallenge > 2000) {
        record.lastChallenge = Date.now();
        this.store.nativePeers.get(record.target.id)?.send({
          type: 'native-binding-challenge',
          nonce: record.nonce,
        });
      }
      const pending = record.pending.splice(0);
      if (record.session.status !== 'active') return;
      for (const event of pending)
        this.store.addEvent({
          eventId: randomUUID(),
          sequence: 0,
          timestamp: event.timestamp,
          channel: event.tag,
          name: event.message || event.tag,
          kind: 'log',
          level: event.level,
          payload: event.message,
          tags: {},
          projectId: record.project.id,
          workspaceId: record.project.workspaceId,
          targetId: record.target.id,
          runtimeInstanceId: record.session.runtimeInstanceId,
          source: 'native',
          deviceId: record.binding.deviceId,
          processId: record.binding.pid,
        });
    } catch {
      this.invalidate(record, 'Native process validation failed. Verify the device/app again.');
    } finally {
      record.busy = false;
      this.publish();
    }
  }
  private current(record: Capture): boolean {
    return (
      this.records.get(record.target.id) === record &&
      this.store.targets.get(record.target.id) === record.target &&
      this.store.projects.get(record.project.workspaceId) === record.project &&
      this.store.nativePeers.get(record.target.id)?.target === record.target &&
      record.target.status === 'connected' &&
      record.target.runtimeInstanceId === record.session.runtimeInstanceId &&
      this.store.devices.some(
        (device) => device.id === record.binding.deviceId && device.status === 'connected',
      )
    );
  }
  private revoke(record: Capture): void {
    if (record.target.binding?.id === record.binding.id) {
      delete record.target.binding;
      delete record.target.deviceId;
    }
    record.target.capabilities = {
      ...record.target.capabilities,
      nativeBinding: {
        status: 'limited',
        reason: 'Device/process binding is unavailable; verify again.',
      },
      nativeLogs: { status: 'unavailable', reason: 'Verified native process is required.' },
    };
  }
  private invalidate(record: Capture, reason: string): void {
    if (this.records.get(record.target.id) !== record) return;
    record.stop();
    clearInterval(record.timer);
    record.pending = [];
    this.revoke(record);
    record.session.status = 'unavailable';
    record.session.reason = reason.slice(0, 512);
    delete record.session.binding;
    this.publish();
  }
  private remove(targetId: string): void {
    const record = this.records.get(targetId);
    if (!record) return;
    record.stop();
    clearInterval(record.timer);
    this.revoke(record);
    this.records.delete(targetId);
    this.publish();
  }
  private publish(): void {
    this.store.nativeLogs = [...this.records.values()].map((record) => ({ ...record.session }));
  }
  closeWorkspace(workspaceId: string): void {
    for (const [id, controller] of this.jobs)
      if (this.store.targets.get(id)?.workspaceId === workspaceId) controller.abort();
    for (const [id, record] of this.records)
      if (record.project.workspaceId === workspaceId) {
        this.jobs.get(id)?.abort();
        this.remove(id);
      }
  }
  close(): void {
    for (const controller of this.jobs.values()) controller.abort();
    for (const id of this.records.keys()) this.remove(id);
  }
}
