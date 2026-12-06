import type { NetworkSession, RequestRecord } from './session';
import type { NetworkRequestInfo } from '../../../protocol/src/network-provider';
import { failureMessage, property, fetchInfo, responseStatus } from './metadata';
import { callable, patch } from './patch';
import type { Callable } from './patch';
import { headerPreview, bodyPreview } from './privacy';
interface XhrState {
  info: NetworkRequestInfo;
  ignored: boolean;
  sent: boolean;
  aborting?: boolean;
  record?: RequestRecord | undefined;
}
function object(value: unknown): value is object {
  return value !== null && (typeof value === 'object' || typeof value === 'function');
}
class XhrCapture {
  private readonly states = new WeakMap<object, XhrState>();
  constructor(
    private readonly target: object,
    private readonly session: NetworkSession,
  ) {}
  open(xhr: unknown, args: unknown[], original: Callable): unknown {
    if (!this.session.active || !object(xhr)) return Reflect.apply(original, xhr, args);
    const state = this.states.get(xhr);
    const previous = state?.record;
    const status = responseStatus(xhr);
    const completed = ready(xhr) === 4 && status !== undefined && status > 0;
    const next: XhrState = {
      info: fetchInfo(this.target, [args[1], { method: args[0] }]).info,
      ignored: this.session.muted,
      sent: false,
    };
    this.states.set(xhr, next);
    let result: unknown;
    try {
      result = Reflect.apply(original, xhr, args);
    } catch (error) {
      if (this.states.get(xhr) === next) {
        if (state) this.states.set(xhr, state);
        else this.states.delete(xhr);
      }
      throw error;
    }
    this.session.finish(
      previous,
      completed ? 'response' : state?.aborting ? 'abort' : 'interrupted',
      completed ? status : undefined,
    );
    return result;
  }
  send(xhr: unknown, args: unknown[], original: Callable): unknown {
    const state = object(xhr) ? this.states.get(xhr) : undefined;
    if (!state || state.sent || state.ignored || !this.session.active)
      return Reflect.apply(original, xhr, args);
    state.sent = true;
    state.info.request = { headers: state.info.request?.headers ?? {}, body: bodyPreview(args[0]) };
    const cleanup = this.listen(xhr, state);
    if (cleanup) {
      state.record = this.session.start('xhr', state.info);
      if (state.record && !state.record.settled) state.record.cleanup = cleanup;
      else cleanup();
    }
    try {
      return Reflect.apply(original, xhr, args);
    } catch (error) {
      this.session.fail(state.record, 'error', failureMessage(error));
      throw error;
    }
  }
  abort(xhr: unknown, args: unknown[], original: Callable): unknown {
    if (!this.session.active) return Reflect.apply(original, xhr, args);
    const state = object(xhr) ? this.states.get(xhr) : undefined;
    const status = responseStatus(xhr);
    const completed = ready(xhr) === 4 && status !== undefined && status > 0;
    if (state) state.aborting = true;
    try {
      const result = Reflect.apply(original, xhr, args);
      this.session.finish(
        state?.record,
        completed ? 'response' : 'abort',
        completed ? status : undefined,
      );
      return result;
    } finally {
      if (state) state.aborting = false;
    }
  }
  private listen(xhr: unknown, state: XhrState): (() => void) | undefined {
    const listeners: Array<{ type: string; receive: () => void }> = [];
    let remove: unknown;
    const cleanup = (): void => {
      if (callable(remove))
        for (const listener of listeners)
          try {
            Reflect.apply(remove, xhr, [listener.type, listener.receive]);
          } catch {
            /* Leave host callbacks untouched. */
          }
    };
    try {
      remove = property(xhr, 'removeEventListener');
      const add = property(xhr, 'addEventListener');
      if (!callable(add) || !callable(remove)) return;
      const outcomes = {
        error: 'error',
        abort: 'abort',
        timeout: 'timeout',
        loadend: 'interrupted',
      } as const;
      for (const type of ['load', 'error', 'abort', 'timeout', 'loadend'] as const) {
        const receive = (): void => {
          if (
            !object(xhr) ||
            this.states.get(xhr) !== state ||
            (ready(xhr) !== 4 && ready(xhr) !== 0)
          )
            return;
          if (type === 'load') {
            this.session.finish(state.record, 'response', responseStatus(xhr), xhr);
            return;
          }
          this.session.fail(
            state.record,
            outcomes[type],
            type === 'error' || type === 'timeout' ? platformError(xhr) : undefined,
          );
        };
        listeners.push({ type, receive });
        Reflect.apply(add, xhr, [type, receive]);
      }
      return cleanup;
    } catch {
      cleanup();
      this.session.dropped++;
      return;
    }
  }
  header(xhr: unknown, args: unknown[], original: Callable): unknown {
    const result = Reflect.apply(original, xhr, args);
    const state = object(xhr) ? this.states.get(xhr) : undefined;
    if (state && !state.sent && this.session.active) {
      const previous = state.info.request?.headers ?? {};
      state.info.request = {
        headers: headerPreview({ ...previous, ...headerPreview([[args[0], args[1]]]) }),
        body: bodyPreview(undefined),
      };
    }
    return result;
  }
}
// React Native's XMLHttpRequest puts the native failure message in `responseText` when a request
// fails or times out (`Unable to resolve host "…"`); a browser leaves it empty. The getter throws
// for a binary `responseType`, so only a text one is read.
function platformError(xhr: unknown): string | undefined {
  try {
    const type = property(xhr, 'responseType');
    if (type !== '' && type !== 'text') return;
    return failureMessage(property(xhr, 'responseText'));
  } catch {
    return;
  }
}
function ready(xhr: unknown): unknown {
  try {
    return property(xhr, 'readyState');
  } catch {
    return undefined;
  }
}
export function installXhr(target: object, session: NetworkSession): (() => void) | undefined {
  const prototype = property(property(target, 'XMLHttpRequest'), 'prototype');
  if (!object(prototype)) return;
  const open = property(prototype, 'open');
  const send = property(prototype, 'send');
  const abort = property(prototype, 'abort');
  if (
    !callable(open) ||
    !callable(send) ||
    !callable(abort) ||
    !callable(property(prototype, 'addEventListener')) ||
    !callable(property(prototype, 'removeEventListener'))
  )
    return;
  const capture = new XhrCapture(target, session);
  const restorers: Array<() => void> = [];
  try {
    restorers.push(
      patch(prototype, 'open', function (this: unknown, ...args: unknown[]) {
        return capture.open(this, args, open);
      }),
    );
    restorers.push(
      patch(prototype, 'send', function (this: unknown, ...args: unknown[]) {
        return capture.send(this, args, send);
      }),
    );
    restorers.push(
      patch(prototype, 'abort', function (this: unknown, ...args: unknown[]) {
        return capture.abort(this, args, abort);
      }),
    );
    const header = property(prototype, 'setRequestHeader');
    if (callable(header))
      restorers.push(
        patch(prototype, 'setRequestHeader', function (this: unknown, ...args: unknown[]) {
          return capture.header(this, args, header);
        }),
      );
    return () => restorers.reverse().forEach((restore) => restore());
  } catch {
    restorers.reverse().forEach((restore) => restore());
    return;
  }
}
