import type { Device, Project } from '@bkb/protocol';
import type { RunNative } from './native/types';
import { runNative } from './native/platform';

// Forwards the SDK listener and registered loopback Metro ports from connected Android
// devices to this machine, so a development build reaches BKB without manual
// `adb reverse`. Existing mappings are never replaced; only mappings BKB created are
// removed on release.
export class PortForwarding {
  private readonly owned = new Map<string, Set<number>>();

  constructor(private readonly run: RunNative = runNative) {}

  async sync(devices: Device[], ports: number[]): Promise<void> {
    const wanted = [...new Set(ports.filter(validPort))];
    const android = devices.filter(
      (device) => device.platform === 'android' && device.status === 'connected',
    );
    await Promise.allSettled(android.map((device) => this.forward(serial(device), wanted)));
  }

  async release(): Promise<void> {
    const removals = [...this.owned].flatMap(([device, ports]) =>
      [...ports].map((port) =>
        this.run('adb', ['-s', device, 'reverse', '--remove', `tcp:${port}`]).catch(() => ''),
      ),
    );
    await Promise.all(removals);
    this.owned.clear();
  }

  private async forward(device: string, ports: number[]): Promise<void> {
    const existing = parseReverseList(await this.run('adb', ['-s', device, 'reverse', '--list']));
    const owned = this.owned.get(device) ?? new Set<number>();
    for (const port of ports) {
      if (existing.has(port)) continue;
      await this.run('adb', ['-s', device, 'reverse', `tcp:${port}`, `tcp:${port}`]);
      owned.add(port);
    }
    if (owned.size) this.owned.set(device, owned);
  }
}

export function parseReverseList(output: string): Set<number> {
  const ports = new Set<number>();
  for (const match of output.matchAll(/\btcp:(\d+)\s+tcp:\d+/g)) ports.add(Number(match[1]));
  return ports;
}

// The SDK listener port plus every registered loopback Metro port.
export function forwardedPorts(endpoint: string, projects: Iterable<Project>): number[] {
  const ports = [portOf(endpoint)];
  for (const project of projects)
    for (const metro of project.metroEndpoints) {
      const url = safeUrl(metro);
      if (url && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
        ports.push(portOf(metro));
    }
  return ports.filter(validPort);
}

function portOf(endpoint: string): number {
  const url = safeUrl(endpoint);
  return url?.port ? Number(url.port) : 0;
}

function safeUrl(value: string): URL | undefined {
  try {
    return new URL(value);
  } catch {
    return undefined;
  }
}

function validPort(port: number): boolean {
  return Number.isInteger(port) && port > 0 && port < 65536;
}

function serial(device: Device): string {
  return device.id.slice('android:'.length);
}
