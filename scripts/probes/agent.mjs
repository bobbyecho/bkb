import { fork } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';

export function startAgent(directory) {
  const child = fork(resolve('apps/desktop/dist/agent.cjs'), [directory], {
    stdio: ['ignore', 'ignore', 'inherit', 'ipc'],
  });
  return { child, request: (command) => requestAgent(child, command) };
}

function requestAgent(child, command) {
  const id = randomUUID();
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => finish(new Error('Agent request timed out.')), 10000);
    function finish(error, snapshot) {
      clearTimeout(timeout);
      child.off('message', receive);
      child.off('exit', exited);
      if (error) reject(error);
      else resolve(snapshot);
    }
    function receive(reply) {
      if (reply?.id !== id) return;
      finish(
        reply.ok ? undefined : new Error(reply.error),
        command.type === 'storage'
          ? reply.storage
          : command.type === 'plugin'
            ? reply.plugin
            : reply.snapshot,
      );
    }
    function exited() {
      finish(new Error('Agent exited before replying.'));
    }
    child.on('message', receive);
    child.once('exit', exited);
    child.send({ id, command }, (error) => {
      if (error) finish(error);
    });
  });
}
