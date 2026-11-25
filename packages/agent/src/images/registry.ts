import { randomUUID } from 'node:crypto';
import type { Target } from '@bkb/protocol';
import {
  diagnosticCommandSchema,
  diagnosticEventSchema,
  diagnosticReplySchema,
  diagnosticCancelSchema,
  getDiagnosticEventRejection,
  getDiagnosticReplyRejection,
} from '@bkb/protocol/diagnostics';
import type { DiagnosticCommand } from '@bkb/protocol/diagnostics';
import type { ImageAction, ImageSession } from '@bkb/protocol/images-workbench';
import type { ImageProvider } from '../../../protocol/src/image-provider';
import { acceptImageObservation, finishOpenImageLoads } from './loads';

interface Registration {
  session: ImageSession;
  send: (message: unknown) => void;
  request?: DiagnosticCommand;
  pending?: DiagnosticCommand;
  timer?: ReturnType<typeof setTimeout>;
  sequence: number;
}
// Image history is only trimmed by size, oldest first; Clear is the only other way out.
const IMAGE_LOAD_LIMIT = 1000;
const IMAGE_LOAD_BYTES = 1024 * 1024;
export class ImageRegistry {
  private readonly registrations = new Map<string, Registration>();
  register(target: Target, providers: ImageProvider[], send: (message: unknown) => void): void {
    this.reserveSlots(target.id, providers);
    this.disconnect(target.id, 'Runtime connection replaced');
    for (const provider of providers) {
      const session: ImageSession = {
        scope: {
          kind: 'runtime',
          projectId: target.projectId,
          workspaceId: target.workspaceId,
          targetId: target.id,
          runtimeInstanceId: target.runtimeInstanceId,
        },
        provider,
        status: 'idle',
        reason: 'Optional image integration connected. Start capture to observe new loads.',
        loads: [],
        dropped: 0,
        droppedEvents: 0,
      };
      this.remove(this.key(target.id, provider.providerInstanceId));
      this.registrations.set(this.key(target.id, provider.providerInstanceId), {
        session,
        send,
        sequence: -1,
      });
    }
  }

  action(input: ImageAction): void {
    const registration = this.registrations.get(this.key(input.targetId, input.providerInstanceId));
    if (!registration) throw new Error('This image provider is no longer registered.');
    const session = registration.session;
    if (input.action === 'clear') {
      clearLoads(session);
      return;
    }
    if (session.status === 'disconnected') throw new Error('The image runtime is disconnected.');
    if (registration.pending) {
      if (input.action !== 'stop') throw new Error('An image capture command is already pending.');
      clearTimeout(registration.timer);
      delete registration.pending;
    }
    if (input.action === 'start' && session.status === 'active') return;
    if (input.action === 'stop' && session.status === 'idle') return;
    this.issue(registration, input.action);
  }
  private issue(registration: Registration, action: 'start' | 'stop'): void {
    const { session } = registration;
    const provider = {
      providerId: session.provider.providerId,
      providerInstanceId: session.provider.providerInstanceId,
      providerVersion: session.provider.providerVersion,
    };
    const request = diagnosticCommandSchema.parse({
      diagnosticsVersion: 1,
      type: 'command',
      tool: 'images',
      scope: session.scope,
      provider,
      requestId: randomUUID(),
      captureId: action === 'start' ? randomUUID() : (session.captureId ?? randomUUID()),
      issuedAtUnixMs: Date.now(),
      expiresAtUnixMs: Date.now() + 5000,
      command: { operation: action === 'start' ? 'images.start' : 'images.stop' },
    });
    registration.pending = request;
    session.status = action === 'start' ? 'starting' : 'stopping';
    session.reason =
      action === 'start'
        ? 'Waiting for the runtime to acknowledge capture.'
        : 'Stopping image capture.';
    if (action === 'stop') {
      delete registration.request;
      finishOpenImageLoads(session.loads, 'Capture stopped');
    }
    registration.timer = setTimeout(() => {
      delete registration.pending;
      delete registration.request;
      session.status = 'error';
      session.reason = 'The runtime did not acknowledge image capture in time.';
      finishOpenImageLoads(session.loads, 'Capture acknowledgement timed out');
      try {
        registration.send(
          diagnosticCancelSchema.parse({
            diagnosticsVersion: 1,
            type: 'cancel',
            tool: 'images',
            scope: request.scope,
            requestId: request.requestId,
            captureId: request.captureId,
            provider: request.provider,
            operation: request.command.operation,
          }),
        );
      } catch {
        this.disconnect(session.scope.targetId, 'Image transport failed');
      }
    }, 5000);
    try {
      registration.send(request);
    } catch {
      this.disconnect(session.scope.targetId, 'Image transport failed');
    }
  }
  receive(targetId: string, input: unknown): boolean {
    const reply = diagnosticReplySchema.safeParse(input);
    if (reply.success && reply.data.tool === 'images') {
      const registration = this.registrations.get(
        this.key(targetId, reply.data.provider.providerInstanceId),
      );
      if (
        !registration?.pending ||
        getDiagnosticReplyRejection(registration.pending, reply.data, 'pending', Date.now())
      )
        return false;
      const request = registration.pending;
      clearTimeout(registration.timer);
      delete registration.pending;
      if (reply.data.outcome.status !== 'ok') {
        registration.session.status = 'error';
        registration.session.reason = 'The runtime rejected image capture.';
        return true;
      }
      const active = request.command.operation === 'images.start';
      registration.session.status = active ? 'active' : 'idle';
      registration.session.reason = active
        ? 'Capturing future image loads from this provider.'
        : 'Image capture stopped.';
      if (active) {
        registration.request = request;
        registration.sequence = -1;
        registration.session.captureId = request.captureId;
      }
      return true;
    }
    return this.receiveEvent(targetId, input);
  }
  private receiveEvent(targetId: string, input: unknown): boolean {
    const parsed = diagnosticEventSchema.safeParse(input);
    if (!parsed.success || parsed.data.tool !== 'images') return false;
    const event = parsed.data;
    const registration = this.registrations.get(
      this.key(targetId, event.provider.providerInstanceId),
    );
    if (
      !registration?.request ||
      registration.session.status !== 'active' ||
      getDiagnosticEventRejection(registration.request, event, 'active') ||
      event.sequence <= registration.sequence
    )
      return false;
    const missing = event.sequence - registration.sequence - 1;
    if (missing > 0) {
      registration.session.droppedEvents += missing;
      finishOpenImageLoads(registration.session.loads, 'Image diagnostic events were dropped');
    }
    registration.sequence = event.sequence;
    if (acceptImageObservation(registration.session.loads, event.event, event.observedAtUnixMs))
      this.trim(registration);
    return true;
  }
  private reserveSlots(targetId: string, providers: ImageProvider[]): void {
    const incoming = new Set(
      providers.map((provider) => this.key(targetId, provider.providerInstanceId)),
    );
    let additional = [...incoming].filter((key) => !this.registrations.has(key)).length;
    for (const [key, registration] of this.registrations) {
      if (this.registrations.size + additional <= 16) return;
      if (
        !incoming.has(key) &&
        ['idle', 'error', 'disconnected'].includes(registration.session.status)
      )
        this.remove(key);
      additional = [...incoming].filter((key) => !this.registrations.has(key)).length;
    }
    if (this.registrations.size + additional > 16)
      throw new Error('Image provider capacity reached. Stop another capture first.');
  }
  private trim(registration: Registration): void {
    const { session } = registration;
    while (
      session.loads.length > IMAGE_LOAD_LIMIT ||
      Buffer.byteLength(JSON.stringify(session.loads)) > IMAGE_LOAD_BYTES
    ) {
      session.loads.shift();
      session.dropped++;
    }
  }
  disconnect(targetId: string, reason = 'Runtime disconnected'): void {
    for (const registration of this.registrations.values()) {
      if (registration.session.scope.targetId !== targetId) continue;
      clearTimeout(registration.timer);
      delete registration.pending;
      delete registration.request;
      registration.session.status = 'disconnected';
      registration.session.reason = reason;
      finishOpenImageLoads(registration.session.loads, reason);
    }
  }
  // Clear for every image session of the workspace (the app reloaded).
  clearWorkspace(workspaceId: string): void {
    for (const registration of this.registrations.values())
      if (registration.session.scope.workspaceId === workspaceId) clearLoads(registration.session);
  }
  removeWorkspace(workspaceId: string): void {
    for (const [key, registration] of this.registrations)
      if (registration.session.scope.workspaceId === workspaceId) this.remove(key);
  }
  snapshot(): ImageSession[] {
    return [...this.registrations.values()].map((registration) => registration.session);
  }
  close(): void {
    for (const key of this.registrations.keys()) this.remove(key);
  }
  private remove(key: string): void {
    clearTimeout(this.registrations.get(key)?.timer);
    this.registrations.delete(key);
  }
  private key(targetId: string, providerInstanceId: string): string {
    return JSON.stringify([targetId, providerInstanceId]);
  }
}

function clearLoads(session: ImageSession): void {
  session.loads = [];
  session.dropped = 0;
  session.droppedEvents = 0;
}
