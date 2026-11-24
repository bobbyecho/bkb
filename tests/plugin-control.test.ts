import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PluginControl } from '../packages/agent/src/plugin-control';
import type { Project, Target } from '../packages/protocol/src/models';

const project = { id: 'p', workspaceId: 'w' } as Project;
const target = {
  id: 'w:r1',
  workspaceId: 'w',
  runtimeInstanceId: 'r1',
  status: 'connected',
} as Target;
const action = (patch: Record<string, unknown> = {}) => ({
  capability: 'queryCache',
  workspaceId: 'w',
  targetId: 'w:r1',
  runtimeInstanceId: 'r1',
  command: { operation: 'refetch', clientId: 'c', queryId: 'q' },
  ...patch,
});

let sent: Array<{
  requestId: string;
  capability: string;
  runtimeInstanceId: string;
  command: unknown;
}>;
let control: PluginControl;
const wire = (requestId: string, patch: Record<string, unknown> = {}) => ({
  type: 'plugin-result',
  requestId,
  capability: 'queryCache',
  runtimeInstanceId: 'r1',
  result: { outcome: 'done', fetchStarted: true },
  ...patch,
});

beforeEach(() => {
  vi.useFakeTimers();
  sent = [];
  control = new PluginControl(new Map([[target.id, target]]), new Map([['w', project]]));
  control.register(target, project, ['queryCache'], (message) => sent.push(message as never));
});
afterEach(() => vi.useRealTimers());

it('sends the command to the runtime and resolves with its validated reply', async () => {
  const pending = control.request(action());
  expect(sent).toHaveLength(1);
  expect(sent[0]).toMatchObject({
    type: 'plugin-command',
    capability: 'queryCache',
    runtimeInstanceId: 'r1',
    command: { operation: 'refetch', clientId: 'c', queryId: 'q' },
  });
  control.receive(target, wire(sent[0]?.requestId ?? ''));
  await expect(pending).resolves.toEqual({
    capability: 'queryCache',
    result: { outcome: 'done', fetchStarted: true },
  });
});

it('rejects a request that does not name the current exact runtime or an active plugin', async () => {
  await expect(control.request(action({ runtimeInstanceId: 'old' }))).rejects.toThrow(
    'current exact runtime',
  );
  await expect(control.request(action({ workspaceId: 'other' }))).rejects.toThrow(
    'current exact runtime',
  );
  await expect(control.request(action({ targetId: 'w:none' }))).rejects.toThrow(
    'current exact runtime',
  );
  await expect(control.request({ ...action(), capability: 'nope' })).rejects.toThrow();
  control.register(target, project, [], () => undefined);
  await expect(control.request(action())).rejects.toThrow('current exact runtime');
  expect(sent).toEqual([]);
});

it('answers with an error after five seconds and ignores a late reply', async () => {
  const pending = control.request(action());
  const assertion = expect(pending).rejects.toThrow('did not answer in time');
  await vi.advanceTimersByTimeAsync(5001);
  await assertion;
  expect(() => control.receive(target, wire(sent[0]?.requestId ?? ''))).not.toThrow();
});

it('ignores replies from the wrong runtime, with the wrong capability or an unknown request id', async () => {
  const pending = control.request(action());
  const requestId = sent[0]?.requestId ?? '';
  const other = { ...target, runtimeInstanceId: 'r2' };
  control.receive(other, wire(requestId));
  control.receive(target, wire(requestId, { runtimeInstanceId: 'r2' }));
  control.receive(target, wire('unknown'));
  control.receive(target, { type: 'plugin-result', requestId });
  let settled = false;
  void pending.then(
    () => (settled = true),
    () => (settled = true),
  );
  await vi.advanceTimersByTimeAsync(10);
  expect(settled).toBe(false);
  control.receive(target, wire(requestId));
  await expect(pending).resolves.toMatchObject({ result: { outcome: 'done' } });
});

it('rejects a reply that is not a result BKB understands', async () => {
  const pending = control.request(action());
  control.receive(target, wire(sent[0]?.requestId ?? '', { result: { outcome: 'other' } }));
  await expect(pending).rejects.toThrow('does not understand');
});

it('rejects pending requests when the runtime goes away and limits what is pending', async () => {
  const first = control.request(action());
  const assertion = expect(first).rejects.toThrow('The app disconnected.');
  control.disconnect(target.id);
  await assertion;
  control.register(target, project, ['queryCache'], (message) => sent.push(message as never));
  const settled: Array<Promise<unknown>> = [];
  for (let index = 0; index < 8; index++)
    settled.push(control.request(action()).catch(() => undefined));
  await expect(control.request(action())).rejects.toThrow('Too many plugin requests');
  control.close();
  await Promise.all(settled);
});

it('does not send when the socket is gone and reports why', async () => {
  control.register(target, project, ['queryCache'], () => {
    throw new Error('SDK session authorization expired or was replaced.');
  });
  await expect(control.request(action())).rejects.toThrow('authorization expired');
});

it('validates a reply against the capability that was asked, not any capability', async () => {
  control.register(target, project, ['stateStores'], (message) => sent.push(message as never));
  const read = { operation: 'read-state', storeId: 'cart' };
  const state = { ...action({ capability: 'stateStores', command: read }) };
  const good = control.request(state);
  control.receive(
    target,
    wire(sent[0]?.requestId ?? '', {
      capability: 'stateStores',
      result: { outcome: 'data', data: { items: [] }, truncated: false },
    }),
  );
  await expect(good).resolves.toEqual({
    capability: 'stateStores',
    result: { outcome: 'data', data: { items: [] }, truncated: false },
  });
  const bad = control.request(state);
  control.receive(
    target,
    wire(sent[1]?.requestId ?? '', {
      capability: 'stateStores',
      result: { outcome: 'done', fetchStarted: true },
    }),
  );
  await expect(bad).rejects.toThrow('does not understand');
});
