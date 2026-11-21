import { randomUUID } from 'node:crypto';
import type { WebSocket } from 'ws';

export function sdkHeartbeat(
  socket: WebSocket,
  kind: 'session' | 'images' | 'assets' | 'storage',
): {
  pong(input: unknown): boolean;
  close(): void;
} {
  let expected: string | undefined;
  const timer = setInterval(() => {
    if (expected) {
      socket.terminate();
      return;
    }
    expected = randomUUID();
    if (socket.readyState === 1)
      socket.send(JSON.stringify({ type: kind + '-ping', nonce: expected }));
  }, 5000);
  return {
    pong: (input) => {
      if (
        !expected ||
        typeof input !== 'object' ||
        input === null ||
        !('nonce' in input) ||
        input.nonce !== expected
      )
        return false;
      expected = undefined;
      return true;
    },
    close: () => clearInterval(timer),
  };
}
