import type {
  QueryCommand,
  QueryResult,
  SqliteCommand,
  SqliteResult,
  StateCommand,
  StateResult,
  Target,
} from '@bkb/protocol';

// What a request for a value comes back as: the value, or the reason there is none.
export type DataReply = QueryResult | StateResult;

function scopeOf(target: Target): {
  workspaceId: string;
  targetId: string;
  runtimeInstanceId: string;
} {
  return {
    workspaceId: target.workspaceId,
    targetId: target.id,
    runtimeInstanceId: target.runtimeInstanceId,
  };
}

// Asks the app to do something with a query and returns what it answered.
export async function sendQueryCommand(
  target: Target,
  command: QueryCommand,
): Promise<QueryResult> {
  const reply = await window.bkb.pluginRequest({
    capability: 'queryCache',
    ...scopeOf(target),
    command,
  });
  if (reply.capability !== 'queryCache') throw new Error('The app answered for another plugin.');
  return reply.result;
}

// Asks the app for the state a store holds now.
export async function sendStateCommand(
  target: Target,
  command: StateCommand,
): Promise<StateResult> {
  const reply = await window.bkb.pluginRequest({
    capability: 'stateStores',
    ...scopeOf(target),
    command,
  });
  if (reply.capability !== 'stateStores') throw new Error('The app answered for another plugin.');
  return reply.result;
}

// Asks the SQLite plugin for a resync, a database's schema or a page of rows.
export async function sendSqliteCommand(
  target: Target,
  command: SqliteCommand,
): Promise<SqliteResult> {
  const reply = await window.bkb.pluginRequest({
    capability: 'sqlite',
    ...scopeOf(target),
    command,
  });
  if (reply.capability !== 'sqlite') throw new Error('The app answered for another plugin.');
  return reply.result;
}
