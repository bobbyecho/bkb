import type { Device, MetroProcessState, MetroServer, Project, Target } from '@bkb/protocol';
import { devicesOnMetro, localHostCheck } from './metro-devices';
import type { IsLocalHost } from './metro-devices';
import type { MetroScan } from './metro-scan';

export interface MetroServerInputs {
  projects: Project[];
  // Metros BKB started or attached, from the live store.
  processes: MetroProcessState[];
  // The `metro.port` each project's bkb.config.json reserves, by workspace.
  reservations: Map<string, number>;
  scan: MetroScan | undefined;
  stalledPorts: Set<number>;
  // Connected SDK runtimes and the known devices, for the devices each Metro serves.
  targets?: Target[];
  devices?: Device[];
  isLocalHost?: IsLocalHost;
}

function loopbackPort(endpoint: string): number | undefined {
  try {
    const url = new URL(endpoint);
    const port = Number(url.port);
    return ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) && port > 0
      ? port
      : undefined;
  } catch {
    return undefined;
  }
}

function candidatePorts(input: MetroServerInputs): number[] {
  const ports = new Set<number>(input.processes.map((process) => process.port));
  for (const project of input.projects)
    for (const endpoint of project.metroEndpoints) {
      const port = loopbackPort(endpoint);
      if (port) ports.add(port);
    }
  for (const port of input.reservations.values()) ports.add(port);
  for (const port of input.scan?.running.keys() ?? []) ports.add(port);
  for (const port of input.scan?.listeners.keys() ?? []) ports.add(port);
  return [...ports].sort((a, b) => a - b);
}

function reservationOf(input: MetroServerInputs, port: number): string | undefined {
  for (const [workspaceId, reserved] of input.reservations)
    if (reserved === port) return workspaceId;
  return undefined;
}

function projectFor(
  input: MetroServerInputs,
  port: number,
  root: string | undefined,
): Project | undefined {
  const process = input.processes.find((entry) => entry.port === port);
  const saved = input.projects.find((project) =>
    project.metroEndpoints.some((endpoint) => loopbackPort(endpoint) === port),
  );
  const reserved = reservationOf(input, port);
  return (
    input.projects.find((project) => project.workspaceId === process?.workspaceId) ??
    saved ??
    input.projects.find((project) => project.workspaceId === reserved) ??
    input.projects.find((project) => root !== undefined && project.root === root)
  );
}

function statusOf(
  process: MetroProcessState | undefined,
  running: boolean,
  occupied: boolean,
): MetroServer['status'] {
  if (process?.status === 'starting') return 'starting';
  if (process?.status === 'error' && !running) return 'error';
  if (running) return 'running';
  return occupied ? 'occupied' : 'not-running';
}

// One row per loopback port, whatever knows about it. A Metro BKB started comes from the live
// store; everything else from the last scan, so a port that has not been scanned is not
// reported as running unless BKB itself runs it.
export function mergeMetroServers(input: MetroServerInputs): MetroServer[] {
  const isLocalHost = input.isLocalHost ?? localHostCheck();
  return candidatePorts(input).map((port) => {
    const devices = devicesOnMetro(port, input.targets ?? [], input.devices ?? [], isLocalHost);
    return { ...buildServer(input, port), ...(devices.length ? { devices } : {}) };
  });
}

function buildServer(input: MetroServerInputs, port: number): MetroServer {
  const process = input.processes.find((entry) => entry.port === port);
  const probe = input.scan?.running.get(port);
  const listener = input.scan?.listeners.get(port);
  const startedByBkb =
    process?.status === 'starting' || process?.status === 'running' || process?.status === 'error';
  const running = !!probe || process?.status === 'running' || process?.status === 'external';
  const occupied = !running && !!listener;
  // Older Metros do not send the project header; the process's working folder stands in.
  const root = probe?.projectRoot ?? (running ? listener?.cwd : undefined);
  const project = projectFor(input, port, root);
  const projectRoot = root ?? project?.root;
  const saved = input.projects.some((entry) =>
    entry.metroEndpoints.some((endpoint) => loopbackPort(endpoint) === port),
  );
  const reservedBy = reservationOf(input, port);
  const known = saved || !!reservedBy || process?.status === 'external';
  const pid = process?.pid ?? (running ? listener?.pid : undefined);
  const command = process?.command ?? (running ? listener?.command : undefined);
  return {
    port,
    endpoint: `http://127.0.0.1:${port}`,
    ...(project ? { workspaceId: project.workspaceId } : {}),
    ...(projectRoot ? { projectRoot } : {}),
    origin: startedByBkb ? 'bkb' : running && !known ? 'unregistered' : 'external',
    status: statusOf(process, running, occupied),
    ...(pid ? { pid } : {}),
    ...(command ? { command } : {}),
    ...(process?.node ? { node: process.node } : {}),
    ...(process?.message ? { message: process.message } : {}),
    ...(reservedBy ? { reservedBy } : {}),
    ...(saved ? { saved } : {}),
    ...(occupied && listener ? { occupant: { name: listener.name, pid: listener.pid } } : {}),
    ...(canStop(startedByBkb, running, listener, !!probe) ? { canStop: true } : {}),
    ...(input.stalledPorts.has(port) && running ? { stopStalled: true } : {}),
  };
}

// BKB may stop what it started, or a Metro whose listening PID is known and which the scan
// just saw answer as a running packager. Anything else is shown but never stopped.
function canStop(
  startedByBkb: boolean,
  running: boolean,
  listener: { pid: number } | undefined,
  scanned: boolean,
): boolean {
  return startedByBkb || (running && scanned && !!listener);
}
