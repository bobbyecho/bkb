import { expect, it } from 'vitest';
import { PluginControlChannel } from '../packages/sdk/src/plugin-control-channel';
import type { PluginProvider } from '../packages/sdk/src/types';

const RUNTIME = 'runtime-1';

function provider(handleCommand?: (command: unknown) => unknown): PluginProvider {
  return {
    capability: 'queryCache',
    instanceId: 'p1',
    subscribe: () => () => undefined,
    ...(handleCommand ? { handleCommand } : {}),
  };
}

function open(handle?: (command: unknown) => unknown) {
  const sent: unknown[] = [];
  const channel = new PluginControlChannel([provider(handle)], RUNTIME);
  channel.send = (message) => {
    sent.push(message);
    return true;
  };
  return { channel, sent };
}

const command = (patch: Record<string, unknown> = {}) => ({
  type: 'plugin-command',
  requestId: 'r1',
  capability: 'queryCache',
  runtimeInstanceId: RUNTIME,
  command: { operation: 'refetch', clientId: 'c', queryId: 'q' },
  ...patch,
});

it('answers a request for this runtime with the plugin result and the same request id', () => {
  const { channel, sent } = open((received) => ({ outcome: 'done', echoed: received }));
  channel.receive(command());
  expect(sent).toEqual([
    {
      type: 'plugin-result',
      requestId: 'r1',
      capability: 'queryCache',
      runtimeInstanceId: RUNTIME,
      result: {
        outcome: 'done',
        echoed: { operation: 'refetch', clientId: 'c', queryId: 'q' },
      },
    },
  ]);
});

it('ignores other runtimes, other message types and request ids it has already served', () => {
  const { channel, sent } = open(() => ({ outcome: 'done', fetchStarted: false }));
  channel.receive(command({ runtimeInstanceId: 'other' }));
  channel.receive(command({ type: 'renders-command' }));
  channel.receive(command({ requestId: '' }));
  channel.receive(command({ requestId: 'x'.repeat(300) }));
  channel.receive('not an object');
  expect(sent).toEqual([]);
  channel.receive(command());
  channel.receive(command());
  expect(sent).toHaveLength(1);
  channel.disconnected();
  channel.receive(command());
  expect(sent).toHaveLength(2);
});

it('reports a refusal when the plugin throws, takes no requests, or the capability is unknown', () => {
  const throwing = open(() => {
    throw new Error('secret internal detail');
  });
  throwing.channel.receive(command());
  expect(throwing.sent[0]).toMatchObject({
    result: { outcome: 'refused', reason: 'The plugin could not handle the request.' },
  });
  const silent = open();
  silent.channel.receive(command());
  expect(silent.sent[0]).toMatchObject({ result: { outcome: 'refused' } });
  const unknown = open(() => ({ outcome: 'done', fetchStarted: true }));
  unknown.channel.receive(command({ capability: 'somethingElse' }));
  expect(unknown.sent[0]).toMatchObject({ result: { outcome: 'refused' } });
});

it('never sends a result that cannot fit one frame', () => {
  const { channel, sent } = open(() => ({
    outcome: 'data',
    data: 'x'.repeat(20000),
    truncated: false,
  }));
  channel.receive(command());
  expect(sent[0]).toMatchObject({
    result: { outcome: 'refused', reason: 'The result was too large to send.' },
  });
  const cyclic: Record<string, unknown> = {};
  cyclic.self = cyclic;
  const loop = open(() => cyclic);
  loop.channel.receive(command({ requestId: 'r2' }));
  expect(loop.sent[0]).toMatchObject({ result: { outcome: 'refused' } });
});
