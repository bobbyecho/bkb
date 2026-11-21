import { createServer } from 'node:http';
export async function networkFixtureServer() {
  const hits = [];
  const timers = new Set();
  const server = createServer((request, response) => {
    let body = '';
    request.on('data', (chunk) => {
      body = (body + chunk).slice(0, 8192);
    });
    request.on('end', () => {
      hits.push({ path: request.url, method: request.method, body });
      respond(request, response, timers);
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    hits,
    endpoint: 'http://127.0.0.1:' + server.address().port,
    close: () =>
      new Promise((resolve) => {
        for (const timer of timers) clearTimeout(timer);
        server.closeAllConnections();
        server.close(resolve);
      }),
  };
}
function respond(request, response, timers) {
  const path = request.url.split('?')[0];
  if (path === '/status') {
    response.end('packager-status:running');
    return;
  }
  if (path === '/json/list') {
    response.end('[]');
    return;
  }
  if (path === '/fail') {
    request.socket.destroy();
    return;
  }
  if (path === '/redirect') {
    response.writeHead(302, { Location: '/json' });
    response.end();
    return;
  }
  response.writeHead(path === '/error' ? 503 : 200, {
    'Content-Type': 'application/json',
    'Set-Cookie': 'fixture-cookie=private',
  });
  if (path === '/stream') {
    response.write('{"message":');
    const timer = setTimeout(() => {
      timers.delete(timer);
      response.end('"stream preserved"}');
    }, 50);
    timers.add(timer);
    return;
  }
  response.end(JSON.stringify({ message: 'visible response', token: 'fixture-secret' }));
}
