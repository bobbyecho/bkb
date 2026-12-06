import { expect, it } from 'vitest';
import {
  SQLITE_FILE_LIMIT,
  agentCommandSchema,
  agentReplySchema,
  snapshotSchema,
  sqliteFileActionSchema,
  sqliteFilesStateSchema,
} from '../packages/protocol/src';
import { SessionStore } from '../packages/agent/src/store';
import { startSdkServer } from '../packages/agent/src/sdk-server';
import { createLogger } from '../packages/sdk/src';
import type { BkbConfig } from '../packages/sdk/src/types';
import { fixtureProject } from './project-harness';

const scope = {
  kind: 'runtime',
  projectId: 'p',
  workspaceId: 'w',
  targetId: 'w:r',
  runtimeInstanceId: 'r',
};
const file = {
  fileId: 'f1',
  name: 'app.db',
  path: 'databases/app.db',
  bytes: 4096,
  readable: true,
  reason: null,
  revision: 1,
};

it('accepts the file fallback actions and bounds their fields', () => {
  for (const operation of ['watch', 'unwatch', 'clear'])
    expect(sqliteFileActionSchema.safeParse({ scope, operation }).success).toBe(true);
  const rows = {
    scope,
    operation: 'read-rows',
    fileId: 'f1',
    table: 'items',
    offset: 0,
    limit: 100,
  };
  expect(sqliteFileActionSchema.safeParse(rows).success).toBe(true);
  expect(sqliteFileActionSchema.safeParse({ ...rows, limit: 101 }).success).toBe(false);
  expect(sqliteFileActionSchema.safeParse({ ...rows, sql: 'DELETE FROM items' }).success).toBe(
    false,
  );
  expect(
    sqliteFileActionSchema.safeParse({ scope: { ...scope, kind: 'artifact' }, operation: 'watch' })
      .success,
  ).toBe(false);
  expect(
    agentCommandSchema.safeParse({ type: 'sqlite-files', action: { scope, operation: 'watch' } })
      .success,
  ).toBe(true);
});

it('bounds the files state carried in the snapshot', () => {
  const state = { targetId: 'w:r', status: 'ready', reason: null, files: [file] };
  expect(sqliteFilesStateSchema.safeParse(state).success).toBe(true);
  const many = { ...state, files: Array.from({ length: SQLITE_FILE_LIMIT + 1 }, () => file) };
  expect(sqliteFilesStateSchema.safeParse(many).success).toBe(false);
  expect(
    sqliteFilesStateSchema.safeParse({ ...state, files: [{ ...file, path: 'x'.repeat(1025) }] })
      .success,
  ).toBe(false);
  expect(sqliteFilesStateSchema.safeParse({ ...state, reason: 'x'.repeat(257) }).success).toBe(
    false,
  );
  expect(sqliteFilesStateSchema.safeParse({ ...state, extra: 1 }).success).toBe(false);
  const reply = {
    id: 'a',
    ok: true,
    sqliteFiles: { outcome: 'refused', reason: 'Open the SQLite tool first.' },
  };
  expect(agentReplySchema.safeParse(reply).success).toBe(true);
});

it('reports the sqlite capability from the hello and keeps it through the snapshot schema', async () => {
  const store = new SessionStore();
  const project = fixtureProject();
  store.projects.set(project.workspaceId, project);
  const close = await startSdkServer(store);
  const config: BkbConfig = {
    projectId: project.id,
    token: project.token,
    connection: { endpoint: store.endpoint },
    app: { id: 'sqlite', name: 'SQLite test' },
  };
  const provider = {
    capability: 'sqlite' as const,
    instanceId: 'sqlite',
    subscribe: () => () => undefined,
  };
  const logger = createLogger({ enabled: true, config, pluginProviders: [provider] });
  try {
    const target = () =>
      snapshotSchema
        .parse(store.snapshot())
        .targets.find((candidate) => candidate.source === 'sdk');
    await expect
      .poll(() => target()?.capabilities?.sqlite?.status, { timeout: 5000 })
      .toBe('available');
    expect(target()?.capabilities?.queryCache?.status).toBe('unavailable');
  } finally {
    logger.disconnect();
    await close();
    store.sqliteFiles.close();
  }
});
