import { expect, it } from 'vitest';
import { PluginControlChannel } from '../packages/sdk/src/plugin-control-channel';

const RUNTIME = 'runtime-1';

function open(handleCommand: (command: unknown) => unknown) {
  const sent: unknown[] = [];
  const channel = new PluginControlChannel(
    [{ capability: 'sqlite', instanceId: 'p1', subscribe: () => () => undefined, handleCommand }],
    RUNTIME,
  );
  channel.send = (message) => {
    sent.push(message);
    return true;
  };
  const receive = (requestId: string) =>
    channel.receive({
      type: 'plugin-command',
      requestId,
      capability: 'sqlite',
      runtimeInstanceId: RUNTIME,
      command: { operation: 'read-schema', connectionId: 'c1' },
    });
  return { sent, receive };
}

it('answers a plugin that reads asynchronously once its promise settles', async () => {
  const { sent, receive } = open(() => Promise.resolve({ outcome: 'schema', tables: [] }));
  receive('r1');
  expect(sent).toEqual([]);
  await Promise.resolve();
  await Promise.resolve();
  expect(sent).toEqual([
    {
      type: 'plugin-result',
      requestId: 'r1',
      capability: 'sqlite',
      runtimeInstanceId: RUNTIME,
      result: { outcome: 'schema', tables: [] },
    },
  ]);
});

it('reports a rejected or oversized asynchronous result as a refusal', async () => {
  const rejected = open(() => Promise.reject(new Error('database is locked')));
  rejected.receive('r1');
  const large = open(() => Promise.resolve({ outcome: 'done', padding: 'x'.repeat(20000) }));
  large.receive('r2');
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(rejected.sent).toMatchObject([
    {
      requestId: 'r1',
      result: { outcome: 'refused', reason: 'The plugin could not handle the request.' },
    },
  ]);
  expect(large.sent).toMatchObject([
    {
      requestId: 'r2',
      result: { outcome: 'refused', reason: 'The result was too large to send.' },
    },
  ]);
});
