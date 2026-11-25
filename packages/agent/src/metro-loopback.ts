import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

// How a Metro on a port can be reached. Devices reach Metro on 127.0.0.1 (adb reverse, the
// Android debug host, dev-client links), so a Metro that answers only on ::1 is unusable.
export type MetroReach = 'ipv4' | 'ipv6-only' | 'none';

export async function metroEndpointListening(endpoint: string): Promise<boolean> {
  try {
    const response = await fetch(new URL('/status', endpoint), {
      signal: AbortSignal.timeout(1000),
    });
    return (await response.text()).includes('packager-status:running');
  } catch {
    return false;
  }
}

export async function metroListening(port: number): Promise<boolean> {
  return metroEndpointListening(`http://127.0.0.1:${port}`);
}

export async function metroReach(
  port: number,
  listening: (endpoint: string) => Promise<boolean> = metroEndpointListening,
): Promise<MetroReach> {
  if (await listening(`http://127.0.0.1:${port}`)) return 'ipv4';
  return (await listening(`http://[::1]:${port}`)) ? 'ipv6-only' : 'none';
}

export function ipv6OnlyMessage(port: number): string {
  return (
    `The Metro on port ${port} listens only on IPv6 (::1), so devices cannot reach it ` +
    'through 127.0.0.1. Stop it on the Metro page, then press Connect to let BKB start it.'
  );
}

// `--dns-result-order` exists from Node 14.18 and 16.4 (every later major has it).
export function supportsDnsResultOrder(version: string): boolean {
  const [major = 0, minor = 0] = version.replace(/^v/, '').split('.').map(Number);
  if (major === 14) return minor >= 18;
  if (major === 16) return minor >= 4;
  return major > 16;
}

// Node 17+ resolves `localhost` to ::1 first, so `expo start --localhost` would bind IPv6 only.
// Resolving IPv4 first keeps the Metro BKB starts on 127.0.0.1, where devices reach it.
export function withIpv4First(
  nodeOptions: string | undefined,
  version: string | undefined,
): string | undefined {
  const flag = '--dns-result-order=ipv4first';
  if (!version || !supportsDnsResultOrder(version)) return nodeOptions;
  if (nodeOptions?.includes('--dns-result-order')) return nodeOptions;
  return nodeOptions ? `${nodeOptions} ${flag}` : flag;
}

// The version of a Node found on PATH, which `resolveNode` reports without one.
export async function nodeVersionOf(path: string): Promise<string | undefined> {
  try {
    const { stdout } = await promisify(execFile)(path, ['--version'], { timeout: 4000 });
    return stdout.trim().replace(/^v/, '') || undefined;
  } catch {
    return undefined;
  }
}
