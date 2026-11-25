import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

export const METRO_SCAN_FIRST_PORT = 8081;
export const METRO_SCAN_LAST_PORT = 8120;

export interface ListenerInfo {
  pid: number;
  name: string;
  command?: string;
  // The process's working folder: the project of a Metro that does not send its root.
  cwd?: string;
}

export interface MetroProbe {
  running: boolean;
  projectRoot?: string;
}

// What the last scan found. `listeners` holds the process that listens on a port that is
// running a Metro or that something reserved, so a Metro and a stranger can be told apart.
export interface MetroScan {
  scannedAt: number;
  running: Map<number, { projectRoot?: string }>;
  listeners: Map<number, ListenerInfo>;
}

export interface ScanDependencies {
  probe: (port: number) => Promise<MetroProbe>;
  listener: (port: number) => Promise<ListenerInfo | undefined>;
}

async function probeAt(origin: string): Promise<MetroProbe> {
  try {
    const response = await fetch(`${origin}/status`, { signal: AbortSignal.timeout(800) });
    const body = await response.text();
    if (!body.includes('packager-status:running')) return { running: false };
    const projectRoot = response.headers.get('x-react-native-project-root');
    return { running: true, ...(projectRoot ? { projectRoot } : {}) };
  } catch {
    return { running: false };
  }
}

// A Metro answers /status with `packager-status:running` and names the project it serves in
// the `x-react-native-project-root` header. One that listens only on ::1 is still listed, so it
// can be seen and stopped.
export async function probeMetro(port: number): Promise<MetroProbe> {
  const ipv4 = await probeAt(`http://127.0.0.1:${port}`);
  return ipv4.running ? ipv4 : probeAt(`http://[::1]:${port}`);
}

async function runTool(file: string, args: string[]): Promise<string> {
  const { stdout } = await promisify(execFile)(file, args, { timeout: 4000 });
  return stdout;
}

// The process that LISTENs on a loopback-reachable TCP port, from lsof (macOS only: BKB does
// not stop processes elsewhere). Undefined when nothing listens or lsof is unavailable.
export async function listenerOnPort(
  port: number,
  run: (file: string, args: string[]) => Promise<string> = runTool,
  platform: NodeJS.Platform = process.platform,
): Promise<ListenerInfo | undefined> {
  if (platform !== 'darwin') return undefined;
  try {
    const listing = await run('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-Fpc']);
    const pid = Number(/^p(\d+)$/m.exec(listing)?.[1]);
    const name = /^c(.+)$/m.exec(listing)?.[1];
    if (!Number.isInteger(pid) || pid <= 0 || !name) return undefined;
    const command = (await run('ps', ['-p', String(pid), '-o', 'command=']).catch(() => '')).trim();
    const cwdListing = await run('lsof', [
      '-nP',
      '-a',
      '-p',
      String(pid),
      '-d',
      'cwd',
      '-Fn',
    ]).catch(() => '');
    const cwd = /^n(\/.+)$/m.exec(cwdListing)?.[1];
    return {
      pid,
      name,
      ...(command ? { command: command.slice(0, 1024) } : {}),
      ...(cwd ? { cwd } : {}),
    };
  } catch {
    return undefined;
  }
}

const DEFAULTS: ScanDependencies = { probe: probeMetro, listener: (port) => listenerOnPort(port) };

// Probes the Metro port range plus `extraPorts` (reserved or saved ports outside it), a few at
// a time, then looks up the listening process of every port that answered or was reserved.
export async function scanMetroPorts(
  extraPorts: number[],
  dependencies: ScanDependencies = DEFAULTS,
  now: () => number = Date.now,
): Promise<MetroScan> {
  const ports = new Set<number>(extraPorts);
  for (let port = METRO_SCAN_FIRST_PORT; port <= METRO_SCAN_LAST_PORT; port++) ports.add(port);
  const queue = [...ports];
  const scan: MetroScan = { scannedAt: now(), running: new Map(), listeners: new Map() };
  const worker = async (): Promise<void> => {
    for (let port = queue.shift(); port !== undefined; port = queue.shift()) {
      const probe = await dependencies.probe(port);
      if (probe.running)
        scan.running.set(port, probe.projectRoot ? { projectRoot: probe.projectRoot } : {});
    }
  };
  await Promise.all(Array.from({ length: 8 }, worker));
  const lookups = new Set([...scan.running.keys(), ...extraPorts]);
  for (const port of lookups) {
    const listener = await dependencies.listener(port);
    if (listener) scan.listeners.set(port, listener);
  }
  return scan;
}
