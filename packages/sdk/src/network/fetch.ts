import type { NetworkSession } from './session';
import { aborted, failureMessage, fetchInfo, property, responseStatus } from './metadata';
import { callable, patch } from './patch';
export function installFetch(target: object, session: NetworkSession): (() => void) | undefined {
  const original = property(target, 'fetch');
  if (!callable(original)) return;
  return patch(target, 'fetch', function (this: unknown, ...args: unknown[]): unknown {
    if (session.muted) return Reflect.apply(original, this, args);
    const { info, signal } = fetchInfo(target, args);
    const record = session.start('fetch', info);
    session.fetchDepth++;
    let result: unknown;
    try {
      result = Reflect.apply(original, this, args);
    } catch (error) {
      session.fail(record, 'error', failureMessage(error));
      throw error;
    } finally {
      session.fetchDepth--;
    }
    if (!record) return result;
    try {
      const then = property(result, 'then');
      if (callable(then))
        return Reflect.apply(then, result, [
          (response: unknown) => {
            session.finish(record, 'response', responseStatus(response), response);
            return response;
          },
          (error: unknown) => {
            session.fail(record, aborted(error, signal) ? 'abort' : 'error', failureMessage(error));
            throw error;
          },
        ]);
    } catch {
      session.finish(record, 'interrupted');
      return result;
    }
    session.finish(record, 'interrupted');
    return result;
  });
}
