import { connect, createServer } from 'node:net';

export const DEFAULT_METRO_PORT = 8081;

function accepts(port: number, host: string): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect({ port, host });
    const done = (result: boolean): void => {
      socket.destroy();
      resolve(result);
    };
    socket.setTimeout(500, () => done(false));
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
  });
}

// A port counts as taken when anything answers on it, on IPv4 or IPv6 loopback, or when it
// cannot be bound. Binding alone misses a server listening on the IPv6 wildcard.
export async function portFree(port: number): Promise<boolean> {
  if ((await accepts(port, '127.0.0.1')) || (await accepts(port, '::1'))) return false;
  return new Promise((resolve) => {
    const server = createServer();
    server.once('error', () => resolve(false));
    server.listen(port, '127.0.0.1', () => server.close(() => resolve(true)));
  });
}

// The project's Metro port: its saved choice, else a registered loopback Metro, else the
// first free port from 8081 that no other project claims.
export async function chooseMetroPort(
  saved: number | undefined,
  registered: string[],
  taken: Set<number>,
  free: (port: number) => Promise<boolean> = portFree,
): Promise<number> {
  if (saved && validPort(saved)) return saved;
  for (const endpoint of registered) {
    const url = parseUrl(endpoint);
    const port = Number(url?.port);
    if (url && ['127.0.0.1', 'localhost'].includes(url.hostname) && validPort(port)) return port;
  }
  for (let port = DEFAULT_METRO_PORT; port < DEFAULT_METRO_PORT + 40; port++)
    if (!taken.has(port) && (await free(port))) return port;
  throw new Error('No free Metro port between 8081 and 8120.');
}

function parseUrl(text: string): URL | undefined {
  try {
    return new URL(text);
  } catch {
    return undefined;
  }
}

function validPort(port: number): boolean {
  return Number.isInteger(port) && port > 1023 && port < 65536;
}
