import { utf8Bytes } from './environment';
import { BodyQueue } from './body-queue';
import type { BodyKind } from './body-queue';
import { RuntimeReload } from './runtime-reload';
import { nativeBindingAvailable, handleNativeBinding } from './native-binding';
import type { SdkEvent } from '../../protocol/src/wire';
import { PROTOCOL_VERSION } from '../../protocol/src/wire';
import { pluginOfChannel } from '../../protocol/src/plugin-channels';
import type { PluginCapability } from '../../protocol/src/plugin-channels';
import type { ConnectionState, LoggerConfig } from './types';

export interface TransportExtension {
  hello: Record<string, unknown>;
  receive(message: unknown): void;
  disconnected(): void;
}

export class LoggerTransport {
  private readonly reload: RuntimeReload;
  private socket: WebSocket | undefined;
  private retry: ReturnType<typeof setTimeout> | undefined;
  private queue: SdkEvent[] = [];
  private inFlight: SdkEvent[] = [];
  private handshakeTimer: ReturnType<typeof setTimeout> | undefined;
  private acknowledgmentTimer: ReturnType<typeof setTimeout> | undefined;
  private stopped = false;
  private failures = 0;
  private state: ConnectionState = 'connecting';
  private dropped = 0;
  // The part of `dropped` that belonged to each plugin's channel.
  private readonly droppedByPlugin: Partial<Record<PluginCapability, number>> = {};
  private bytes = 0;
  private readonly bodies = new BodyQueue();
  private bodyTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly config: LoggerConfig,
    private readonly runtimeInstanceId: string,
    private readonly extension?: TransportExtension,
    private readonly onStop?: () => void,
  ) {
    this.reload = new RuntimeReload(runtimeInstanceId, config.reload);
    this.connect();
  }

  acceptsEvents(): boolean {
    return !this.stopped;
  }

  getState(): ConnectionState {
    return this.state;
  }
  getDropped(): number {
    return this.dropped;
  }

  // Counts an event that will never be sent, and whose plugin it belonged to.
  private drop(event: SdkEvent): void {
    this.dropped++;
    const plugin = pluginOfChannel(event.channel);
    if (plugin) this.droppedByPlugin[plugin] = (this.droppedByPlugin[plugin] ?? 0) + 1;
  }

  // Sent with every batch once something was dropped, so BKB can say its lists have gaps.
  private dropReport(): { dropped?: { total: number; plugins: Record<string, number> } } {
    const plugins: Record<string, number> = { ...this.droppedByPlugin };
    let total = this.dropped;
    for (const provider of this.config.pluginProviders ?? []) {
      const lost = provider.droppedCount ? provider.droppedCount() : 0;
      if (!lost) continue;
      plugins[provider.capability] = (plugins[provider.capability] ?? 0) + lost;
      total += lost;
    }
    return total ? { dropped: { total, plugins } } : {};
  }

  enqueue(event: SdkEvent): void {
    if (this.stopped) return;
    const bytes = utf8Bytes(JSON.stringify(event));
    if (bytes > 59000) {
      this.drop(event);
      return;
    }
    while (this.queue.length + this.inFlight.length >= 200 || this.bytes + bytes > 1024 * 1024) {
      const removed = this.queue.shift();
      if (!removed) {
        this.drop(event);
        return;
      }
      this.bytes -= utf8Bytes(JSON.stringify(removed));
      this.drop(removed);
    }
    this.bytes += bytes;
    this.queue.push(event);
    this.flush();
  }

  // A full network body, sent to the agent apart from the events (see BodyQueue).
  enqueueBody(bodyId: string, text: string, kind?: BodyKind): void {
    if (this.stopped) return;
    this.bodies.add(bodyId, text, kind);
    this.scheduleBodies(0);
  }

  private scheduleBodies(delayMs: number): void {
    if (this.stopped || this.bodyTimer !== undefined || !this.bodies.size) return;
    this.bodyTimer = setTimeout(() => {
      this.bodyTimer = undefined;
      this.sendBody();
    }, delayMs);
  }

  // One frame per turn of the event loop; waits while the socket still has much to send. A
  // disconnected transport resumes when the agent answers `ready` again.
  private sendBody(): void {
    const socket = this.socket;
    if (this.state !== 'connected' || !socket || socket.readyState !== 1) return;
    if (socket.bufferedAmount > 262144) {
      this.scheduleBodies(50);
      return;
    }
    const frame = this.bodies.next();
    if (frame === undefined) return;
    try {
      socket.send(frame);
    } catch {
      socket.close();
      return;
    }
    this.scheduleBodies(0);
  }

  disconnect(): void {
    if (this.stopped) return;
    this.stopped = true;
    this.state = 'disconnected';
    this.onStop?.();
    this.extension?.disconnected();
    if (this.handshakeTimer !== undefined) clearTimeout(this.handshakeTimer);
    if (this.retry !== undefined) clearTimeout(this.retry);
    if (this.acknowledgmentTimer !== undefined) clearTimeout(this.acknowledgmentTimer);
    if (this.bodyTimer !== undefined) clearTimeout(this.bodyTimer);
    this.bodyTimer = undefined;
    this.bodies.clear();
    this.dropped += this.queue.length + this.inFlight.length;
    this.queue = [];
    this.inFlight = [];
    this.bytes = 0;
    this.socket?.close();
  }

  sendDiagnostic(message: unknown): boolean {
    const socket = this.socket;
    if (
      this.state !== 'connected' ||
      !socket ||
      socket.readyState !== 1 ||
      socket.bufferedAmount > 65536
    )
      return false;
    try {
      const frame = JSON.stringify(message);
      if (frame.length > 16000 || utf8Bytes(frame) > 60000) return false;
      socket.send(frame);
      return true;
    } catch {
      return false;
    }
  }

  private connect(): void {
    if (this.stopped || typeof WebSocket === 'undefined') {
      this.state = 'disconnected';
      return;
    }
    try {
      const socket = new WebSocket(this.config.connection.endpoint);
      this.socket = socket;
      this.handshakeTimer = setTimeout(() => this.expireSocket(socket), 5000);
      socket.onopen = () => {
        if (this.current(socket)) this.greet(socket);
      };
      socket.onmessage = (message) => {
        if (this.current(socket)) this.receive(message.data);
      };
      socket.onerror = () => {
        if (this.current(socket)) this.expireSocket(socket);
      };
      socket.onclose = (event) => {
        if (!this.current(socket)) return;
        this.socket = undefined;
        if (this.handshakeTimer !== undefined) clearTimeout(this.handshakeTimer);
        if (event.code === 1008) {
          this.disconnect();
          return;
        }
        this.scheduleReconnect();
      };
    } catch {
      this.scheduleReconnect();
    }
  }

  private receive(frame: unknown): void {
    if (typeof frame !== 'string' || frame.length > 4096) return;
    try {
      const reply: unknown = JSON.parse(frame);
      if (typeof reply !== 'object' || reply === null || !('type' in reply)) return;
      if (
        reply.type === 'ready' &&
        'protocolVersion' in reply &&
        reply.protocolVersion === PROTOCOL_VERSION
      ) {
        if (this.handshakeTimer !== undefined) clearTimeout(this.handshakeTimer);
        this.state = 'connected';
        this.failures = 0;
        this.extension?.receive(reply);
        this.flush();
        this.scheduleBodies(0);
      } else if (reply.type === 'ready') {
        this.socket?.close(1008, 'Unsupported SDK protocol');
      } else if (this.state !== 'connected') return;
      else if (this.sessionPing(reply)) return;
      else if (
        reply.type === 'ack' &&
        'sequence' in reply &&
        reply.sequence === this.inFlight[this.inFlight.length - 1]?.sequence
      ) {
        if (this.acknowledgmentTimer !== undefined) clearTimeout(this.acknowledgmentTimer);
        for (const event of this.inFlight) this.bytes -= utf8Bytes(JSON.stringify(event));
        this.inFlight = [];
        this.flush();
      } else if (
        !handleNativeBinding(reply) &&
        !this.reload.receive(reply, (message) => this.sendDiagnostic(message))
      )
        this.extension?.receive(reply);
    } catch {
      this.socket?.close();
    }
  }

  private greet(socket: WebSocket): void {
    try {
      socket.send(
        JSON.stringify({
          ...this.extension?.hello,
          ...(nativeBindingAvailable() ? { nativeBinding: 'rn-native-log-v1' } : {}),
          ...(typeof this.config.reload === 'function' ? { runtimeReload: 'sdk-reload-v1' } : {}),
          sessionProtocol: 1,
          capabilityVersion: 1,
          ...(this.config.runtimeMetadata ? { runtimeMetadata: this.config.runtimeMetadata } : {}),
          ...(this.config.bundleOrigin ? { bundleOrigin: this.config.bundleOrigin } : {}),
          type: 'hello',
          protocolVersion: PROTOCOL_VERSION,
          projectId: this.config.projectId,
          token: this.config.connection.token,
          runtimeInstanceId: this.runtimeInstanceId,
          app: { ...this.config.app, name: this.config.app.name ?? this.config.app.id },
        }),
      );
    } catch {
      socket.close();
    }
  }

  private expireSocket(socket: WebSocket): void {
    if (!this.current(socket)) return;
    this.socket = undefined;
    if (this.handshakeTimer !== undefined) clearTimeout(this.handshakeTimer);
    this.scheduleReconnect();
    try {
      socket.close();
    } catch {
      /* A connecting socket may reject close. */
    }
  }

  private current(socket: WebSocket): boolean {
    return !this.stopped && this.socket === socket;
  }
  private sessionPing(reply: object): boolean {
    if (!('type' in reply) || reply.type !== 'session-ping') return false;
    if ('nonce' in reply && typeof reply.nonce === 'string' && /^[a-f0-9-]{36}$/.test(reply.nonce))
      this.sendDiagnostic({ type: 'session-pong', nonce: reply.nonce });
    return true;
  }
  private scheduleReconnect(): void {
    this.extension?.disconnected();
    this.state = 'disconnected';
    if (this.acknowledgmentTimer !== undefined) clearTimeout(this.acknowledgmentTimer);
    this.queue = this.inFlight.concat(this.queue);
    this.inFlight = [];
    this.bodies.restart();
    if (this.stopped) return;
    if (this.retry !== undefined) clearTimeout(this.retry);
    const delay = Math.min(1000 * Math.pow(2, this.failures++), 30000);
    this.retry = setTimeout(() => {
      this.state = 'connecting';
      this.connect();
    }, delay);
  }

  private flush(): void {
    if (this.state !== 'connected' || this.socket?.readyState !== 1 || this.inFlight.length) return;
    try {
      const batch: SdkEvent[] = [];
      while (this.queue.length && !batch.length) {
        let characters = 512;
        for (const event of this.queue.slice(0, 100)) {
          const size = utf8Bytes(JSON.stringify(event));
          if (characters + size > 60000) break;
          characters += size;
          batch.push(event);
        }
        if (!batch.length) {
          const removed = this.queue.shift();
          if (removed) {
            this.bytes -= utf8Bytes(JSON.stringify(removed));
            this.drop(removed);
          }
        }
      }
      if (!batch.length) return;
      this.inFlight = batch;
      this.queue.splice(0, batch.length);
      const socket = this.socket;
      this.acknowledgmentTimer = setTimeout(() => socket.close(), 5000);
      socket.send(JSON.stringify({ type: 'events', events: batch, ...this.dropReport() }));
    } catch {
      this.socket.close();
    }
  }
}
