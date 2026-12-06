import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { expect, it, vi } from 'vitest';

class FakeAgentProcess extends EventEmitter {
  stdout = new PassThrough();
  stderr = new PassThrough();
  postMessage = vi.fn();
  kill = vi.fn();
}

const forked: FakeAgentProcess[] = [];
vi.mock('electron', () => ({
  utilityProcess: {
    fork: () => {
      const child = new FakeAgentProcess();
      forked.push(child);
      return child;
    },
  },
}));

const { AgentClient } = await import('../apps/desktop/src/main/agent-client');

it('keeps why the agent stopped and starts a new one on restart', async () => {
  const agent = new AgentClient('/tmp/bkb-data');
  const first = forked[0];
  first?.emit('message', { type: 'ready' });
  await agent.ready;
  expect(agent.stoppedBecause()).toBeUndefined();

  first?.stderr.write("Error: ENOENT: no such file or directory, open '/tmp/x.db'\n");
  await new Promise((resolve) => setImmediate(resolve));
  first?.emit('exit', 1);
  expect(agent.stoppedBecause()).toEqual({
    exitCode: 1,
    log: "Error: ENOENT: no such file or directory, open '/tmp/x.db'\n",
  });
  await expect(agent.request({ type: 'snapshot' })).rejects.toThrow('Agent stopped.');

  const restarted = agent.restart();
  expect(forked).toHaveLength(2);
  forked[1]?.emit('message', { type: 'ready' });
  await restarted;
  expect(agent.stoppedBecause()).toBeUndefined();
  await agent.restart();
  expect(forked).toHaveLength(2);
});
