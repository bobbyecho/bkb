import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

export async function startImageServer() {
  const png = await readFile(
    'fixtures/rn-070/node_modules/react-native/Libraries/LogBox/UI/LogBoxImages/close.png',
  );
  const counts = {};
  const timers = new Set();
  const server = createServer((request, response) => {
    const path = new URL(request.url, 'http://127.0.0.1').pathname;
    counts[path] = (counts[path] ?? 0) + 1;
    if (path === '/missing.png') {
      response.writeHead(404);
      response.end();
      return;
    }
    const finish = () => {
      response.writeHead(200, {
        'content-type': 'image/png',
        'content-length': png.length,
        'cache-control': 'public, max-age=3600',
      });
      response.end(png);
    };
    if (path === '/slow.png') {
      const timer = setTimeout(() => {
        timers.delete(timer);
        if (!response.destroyed) finish();
      }, 6000);
      timers.add(timer);
    } else finish();
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  if (!address || typeof address === 'string')
    throw new Error('Image HTTP server has no TCP address.');
  return {
    port: address.port,
    counts,
    png,
    close: () =>
      new Promise((resolve) => {
        timers.forEach(clearTimeout);
        server.closeAllConnections();
        server.close(resolve);
      }),
  };
}
