import { publishCacheEvent, trackedClients } from './hub';
import { readQueryData, runQueryAction } from './actions';

type Operation = 'refetch' | 'invalidate' | 'read-data';

interface Command {
  operation: Operation;
  clientId: string;
  queryId: string;
}

// Sends every query row again. It needs only the client.
interface Resync {
  operation: 'resync';
  clientId: string;
}

function field(value: unknown, key: string): unknown {
  if (typeof value !== 'object' || value === null) return undefined;
  try {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    return descriptor && 'value' in descriptor ? (descriptor.value as unknown) : undefined;
  } catch {
    return undefined;
  }
}

function parseCommand(command: unknown): Command | Resync | undefined {
  const operation = field(command, 'operation');
  const clientId = field(command, 'clientId');
  const queryId = field(command, 'queryId');
  if (operation === 'resync' && typeof clientId === 'string' && clientId && clientId.length <= 256)
    return { operation, clientId };
  if (operation !== 'refetch' && operation !== 'invalidate' && operation !== 'read-data')
    return undefined;
  if (typeof clientId !== 'string' || !clientId || clientId.length > 256) return undefined;
  if (typeof queryId !== 'string' || !queryId || queryId.length > 512) return undefined;
  return { operation, clientId, queryId };
}

// Serves the requests BKB makes to the plugin: refetch or invalidate one query of one client,
// read its data, or send all rows again. Anything else, or a client that is not tracked, is refused.
export function handleQueryCommand(command: unknown): unknown {
  const parsed = parseCommand(command);
  if (!parsed) return { outcome: 'refused', reason: 'The request was not understood.' };
  const tracked = trackedClients().find((candidate) => candidate.clientId === parsed.clientId);
  if (!tracked) return { outcome: 'refused', reason: 'That query client is not tracked.' };
  if (parsed.operation === 'resync') {
    tracked.watcher.resend();
    return { outcome: 'done', fetchStarted: false };
  }
  if (parsed.operation === 'read-data') return readQueryData(tracked.client, parsed.queryId);
  return runQueryAction(
    tracked.client,
    tracked.clientId,
    parsed.operation,
    parsed.queryId,
    publishCacheEvent,
  );
}
