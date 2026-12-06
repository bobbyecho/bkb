import { MAX_PLUGIN_RESULT_CHARACTERS } from '../../protocol/src/plugin-channels';
import type { PluginResultMessage } from '../../protocol/src/plugin-channels';
import { read } from './renders/access';
import type { TransportExtension } from './transport';
import type { PluginProvider } from './types';

const MAX_REQUEST_ID = 256;
const SEEN_LIMIT = 64;

function refusal(reason: string): { outcome: 'refused'; reason: string } {
  return { outcome: 'refused', reason };
}

function couldNotHandle(): { outcome: 'refused'; reason: string } {
  return refusal('The plugin could not handle the request.');
}

function isThenable(value: unknown): value is PromiseLike<unknown> {
  return value instanceof Promise;
}

// The result as JSON text, or undefined when it cannot be encoded (a cycle, a bigint).
function encoded(result: unknown): string | undefined {
  try {
    return JSON.stringify(result);
  } catch {
    return undefined;
  }
}

// Answers the requests BKB makes to a plugin (refetch a query, read its data). A request is
// served only if it names this runtime and a plugin that takes requests, carries a request id
// not seen before, and arrives as a plain object. The reply always fits one transport frame.
export class PluginControlChannel implements TransportExtension {
  readonly hello: Record<string, unknown> = {};
  send: (message: unknown) => boolean = () => false;
  private readonly seen = new Set<string>();

  constructor(
    private readonly providers: PluginProvider[],
    private readonly runtimeInstanceId: string,
  ) {}

  receive(message: unknown): void {
    if (
      read(message, 'type') !== 'plugin-command' ||
      read(message, 'runtimeInstanceId') !== this.runtimeInstanceId
    )
      return;
    const requestId = read(message, 'requestId');
    const capability = read(message, 'capability');
    if (
      typeof requestId !== 'string' ||
      !requestId ||
      requestId.length > MAX_REQUEST_ID ||
      this.seen.has(requestId)
    )
      return;
    this.seen.add(requestId);
    if (this.seen.size > SEEN_LIMIT) this.seen.delete(this.seen.values().next().value ?? '');
    const provider = this.providers.find(
      (candidate) => candidate.capability === capability && !!candidate.handleCommand,
    );
    if (!provider) {
      this.reply(
        requestId,
        this.capabilityOf(capability),
        refusal('This app does not take requests for that plugin.'),
      );
      return;
    }
    const result = this.run(provider, read(message, 'command'));
    // A plugin that reads asynchronously (SQLite) answers with a promise.
    if (isThenable(result))
      result.then(
        (settled) => this.reply(requestId, provider.capability, settled),
        () => this.reply(requestId, provider.capability, couldNotHandle()),
      );
    else this.reply(requestId, provider.capability, result);
  }

  disconnected(): void {
    this.seen.clear();
  }

  private run(provider: PluginProvider, command: unknown): unknown {
    try {
      return provider.handleCommand ? provider.handleCommand(command) : refusal('Not supported.');
    } catch {
      return couldNotHandle();
    }
  }

  private capabilityOf(value: unknown): PluginResultMessage['capability'] {
    const known = this.providers.find((provider) => provider.capability === value);
    return known ? known.capability : 'queryCache';
  }

  private reply(
    requestId: string,
    capability: PluginResultMessage['capability'],
    result: unknown,
  ): void {
    const text = encoded(result);
    const body =
      text === undefined || text.length > MAX_PLUGIN_RESULT_CHARACTERS
        ? refusal('The result was too large to send.')
        : result;
    const message: PluginResultMessage = {
      type: 'plugin-result',
      requestId,
      capability,
      runtimeInstanceId: this.runtimeInstanceId,
      result: body,
    };
    this.send(message);
  }
}
