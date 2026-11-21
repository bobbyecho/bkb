import { WebSocket } from 'ws';
import { once } from 'node:events';

export async function reloadFixture(endpoint, expo) {
  if (!expo) {
    const response = await fetch(new URL('/reload', endpoint), {
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error('Owned Metro reload returned HTTP ' + response.status);
    return;
  }
  const url = new URL('/message', endpoint);
  url.protocol = 'ws:';
  const socket = new WebSocket(url, {
    origin: new URL(endpoint).origin,
    handshakeTimeout: 5000,
    maxPayload: 4096,
  });
  socket.on('error', () => undefined);
  let timeout;
  try {
    await once(socket, 'open');
    await new Promise((resolve, reject) => {
      timeout = setTimeout(
        () => reject(new Error('Expo did not acknowledge the reload broadcast.')),
        5000,
      );
      socket.once('error', reject);
      socket.once('message', (frame) => {
        try {
          const reply = JSON.parse(frame.toString());
          if (reply.version === 2 && reply.method === 'reload') resolve();
          else reject(new Error('Unexpected Expo reload acknowledgment.'));
        } catch (error) {
          reject(error);
        }
      });
      socket.send(JSON.stringify({ version: 2, method: 'reload' }), (error) => {
        if (error) reject(error);
      });
    });
  } finally {
    clearTimeout(timeout);
    socket.removeAllListeners('message');
    socket.terminate();
  }
}
