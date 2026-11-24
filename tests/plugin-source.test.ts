import { expect, it } from 'vitest';
import { resolvePluginSource } from '../packages/protocol/src/plugin-source';
import { pluginSourceSelectionSchema } from '../packages/protocol/src/plugin-source-selection';
import type { AgentSnapshot, LogEvent } from '../packages/protocol/src/models';

const selection = { workspaceId: 'w', targetId: 'w:r', runtimeInstanceId: 'r', eventId: 'e1' };
const source = { file: 'src/cart.ts', line: 7, column: 22 };

const storeUpdate = (patch: Record<string, unknown> = {}) => ({
  storeId: 'cart',
  store: 'cart',
  action: 'addItem',
  duringAsyncAction: false,
  changes: [],
  omittedChanges: 0,
  timestamp: 1,
  source,
  ...patch,
});

const queryRow = (rowSource: typeof source | null) => ({
  kind: 'row',
  clientId: 'queryClient',
  timestamp: 1,
  row: {
    clientId: 'queryClient',
    queryId: 'q',
    key: "['a']",
    status: 'fresh',
    observers: 1,
    fetchCount: 1,
    updatedAt: 1,
    refetchable: true,
    source: rowSource,
  },
});

function snapshotWith(
  event: Partial<LogEvent> | undefined,
  projects = [{ workspaceId: 'w', root: '/p' }],
) {
  const events = event
    ? [
        {
          eventId: 'e1',
          channel: 'bkb.state-stores',
          workspaceId: 'w',
          targetId: 'w:r',
          runtimeInstanceId: 'r',
          source: 'sdk',
          payload: storeUpdate(),
          ...event,
        },
      ]
    : [];
  return { projects, events } as unknown as AgentSnapshot;
}

it('finds where a store is created from the retained update', () => {
  const found = resolvePluginSource(snapshotWith({}), selection);
  expect(found.source).toEqual(source);
  expect(found.project.workspaceId).toBe('w');
});

it('finds where a query client is created from a retained row', () => {
  const snapshot = snapshotWith({ channel: 'bkb.query-cache', payload: queryRow(source) });
  expect(resolvePluginSource(snapshot, selection).source).toEqual(source);
});

it('refuses an event that is not the named runtime’s retained plugin event', () => {
  const refused = /no longer retained/;
  expect(() => resolvePluginSource(snapshotWith(undefined), selection)).toThrow(refused);
  expect(() => resolvePluginSource(snapshotWith({ runtimeInstanceId: 'old' }), selection)).toThrow(
    refused,
  );
  expect(() => resolvePluginSource(snapshotWith({ targetId: 'other' }), selection)).toThrow(
    refused,
  );
  expect(() => resolvePluginSource(snapshotWith({ source: 'native' }), selection)).toThrow(refused);
  expect(() => resolvePluginSource(snapshotWith({ channel: 'custom' }), selection)).toThrow(
    refused,
  );
  expect(() => resolvePluginSource(snapshotWith({}, []), selection)).toThrow(refused);
});

it('refuses a payload that is not a valid update and one without a source', () => {
  const refused = /no longer retained/;
  expect(() => resolvePluginSource(snapshotWith({ payload: { source } }), selection)).toThrow(
    refused,
  );
  expect(() =>
    resolvePluginSource(snapshotWith({ payload: storeUpdate({ source: null }) }), selection),
  ).toThrow(refused);
  const row = snapshotWith({ channel: 'bkb.query-cache', payload: queryRow(null) });
  expect(() => resolvePluginSource(row, selection)).toThrow(refused);
});

it('accepts only the four ids, so a path in the request is rejected before anything is read', () => {
  expect(pluginSourceSelectionSchema.safeParse(selection).success).toBe(true);
  expect(pluginSourceSelectionSchema.safeParse({ ...selection, file: '/etc/passwd' }).success).toBe(
    false,
  );
  expect(pluginSourceSelectionSchema.safeParse({ ...selection, eventId: '' }).success).toBe(false);
});
