import { inspectorFailureReason } from './inspector-error';
import type { InspectorProvider } from '../../protocol/src/inspector-provider';
import type { TransportExtension } from './transport';
import { utf8Bytes } from './environment';
export class InspectorChannel implements TransportExtension {
  readonly hello: Record<string, unknown>;
  private generation = 0;
  private busy = false;
  private readonly seen = new Set<string>();
  send: (message: unknown) => boolean = () => false;
  constructor(private readonly provider: InspectorProvider) {
    this.hello = { inspector: provider.instanceId };
  }
  receive(message: unknown): void {
    if (
      !message ||
      typeof message !== 'object' ||
      !('type' in message) ||
      message.type !== 'inspector-command'
    )
      return;
    if (
      !('instanceId' in message) ||
      message.instanceId !== this.provider.instanceId ||
      !('requestId' in message) ||
      typeof message.requestId !== 'string' ||
      message.requestId.length > 256 ||
      !('command' in message) ||
      !message.command ||
      typeof message.command !== 'object'
    )
      return;
    const command = message.command;
    if (!('operation' in command)) return;
    const requestId = message.requestId;
    if (this.seen.has(requestId)) return;
    this.seen.add(requestId);
    if (this.seen.size > 64) this.seen.delete(this.seen.values().next().value ?? '');
    if (this.busy) {
      this.reply(requestId, undefined, 'An inspector operation is already pending.');
      return;
    }
    if (command.operation !== 'measure' && command.operation !== 'inspect') return;
    if (
      command.operation === 'inspect' &&
      (!('x' in command) ||
        !('y' in command) ||
        !validCoordinate(command.x) ||
        !validCoordinate(command.y))
    )
      return;
    const index = 'index' in command ? command.index : undefined;
    if (
      index !== undefined &&
      (typeof index !== 'number' || Math.floor(index) !== index || index < 0 || index >= 40)
    )
      return;
    const operation =
      command.operation === 'measure'
        ? () => this.provider.measure()
        : () =>
            this.provider.inspect(
              'x' in command ? Number(command.x) : 0,
              'y' in command ? Number(command.y) : 0,
              typeof index === 'number' ? index : undefined,
            );
    void this.execute(requestId, operation);
  }
  private async execute(requestId: string, operation: () => Promise<unknown>): Promise<void> {
    this.busy = true;
    const generation = this.generation;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const data = await Promise.race([
        Promise.resolve().then(operation),
        new Promise<never>((_resolve, reject) => {
          timer = setTimeout(() => reject(new Error('Inspector callback timed out.')), 4000);
        }),
      ]);
      if (generation === this.generation) this.reply(requestId, data);
    } catch (error) {
      if (generation === this.generation)
        this.reply(requestId, undefined, inspectorFailureReason(error));
    } finally {
      clearTimeout(timer);
      this.busy = false;
    }
  }
  private reply(requestId: string, data?: unknown, error?: string): void {
    const reply = {
      type: 'inspector-result',
      requestId,
      instanceId: this.provider.instanceId,
      ...(error ? { error } : { data }),
    };
    const encoded = JSON.stringify(reply);
    if (encoded.length > 15000 || utf8Bytes(encoded) > 58000)
      this.send({
        type: 'inspector-result',
        requestId,
        instanceId: this.provider.instanceId,
        error: 'Inspector result exceeds its bounded payload budget.',
      });
    else this.send(reply);
  }
  disconnected(): void {
    this.generation++;
    this.seen.clear();
  }
}
function validCoordinate(value: unknown): boolean {
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= 100000;
}
