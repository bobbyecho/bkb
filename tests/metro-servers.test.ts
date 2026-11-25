import { describe, expect, it, vi } from 'vitest';
import type { MetroProcessState, Project } from '../packages/protocol/src/models';
import { listenerOnPort, scanMetroPorts } from '../packages/agent/src/metro-scan';
import type { MetroScan, ScanDependencies } from '../packages/agent/src/metro-scan';
import { mergeMetroServers } from '../packages/agent/src/metro-servers';
import type { MetroServerInputs } from '../packages/agent/src/metro-servers';
import { stopMetroOnPort } from '../packages/agent/src/metro-stop';
import type { StopDependencies } from '../packages/agent/src/metro-stop';

const project = (id: string, root: string, endpoints: string[] = []): Project => ({
  id,
  workspaceId: id,
  name: id,
  root,
  framework: 'react-native',
  reactNativeVersion: '0.70.15',
  token: 't',
  metroEndpoints: endpoints,
});

const scan = (
  running: Array<[number, string?]>,
  listeners: Array<[number, string, number]> = [],
): MetroScan => ({
  scannedAt: 1,
  running: new Map(running.map(([port, root]) => [port, root ? { projectRoot: root } : {}])),
  listeners: new Map(listeners.map(([port, name, pid]) => [port, { pid, name }])),
});

function inputs(changes: Partial<MetroServerInputs>): MetroServerInputs {
  return {
    projects: [],
    processes: [],
    reservations: new Map(),
    scan: undefined,
    stalledPorts: new Set(),
    ...changes,
  };
}

describe('merging Metro servers by port', () => {
  it('reports a Metro BKB started from the live store, even before any scan', () => {
    const process: MetroProcessState = {
      workspaceId: 'a',
      port: 8082,
      status: 'running',
      node: '16.20.2',
      pid: 4312,
      command: 'node cli.js start',
    };
    const [row] = mergeMetroServers(
      inputs({ projects: [project('a', '/work/a')], processes: [process] }),
    );
    expect(row).toMatchObject({
      port: 8082,
      origin: 'bkb',
      status: 'running',
      workspaceId: 'a',
      node: '16.20.2',
      pid: 4312,
      canStop: true,
    });
  });

  it('joins a saved endpoint, a reservation and a scan hit on one row', () => {
    const rows = mergeMetroServers(
      inputs({
        projects: [project('a', '/work/a', ['http://localhost:8083'])],
        reservations: new Map([['a', 8083]]),
        scan: scan([[8083, '/work/a']], [[8083, 'node', 99]]),
      }),
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      origin: 'external',
      status: 'running',
      saved: true,
      reservedBy: 'a',
      pid: 99,
      canStop: true,
    });
  });

  it('shows saved and reserved ports that nothing answers on as not running, without Stop', () => {
    const rows = mergeMetroServers(
      inputs({
        projects: [project('a', '/work/a', ['http://127.0.0.1:8090'])],
        reservations: new Map([['a', 8084]]),
        scan: scan([]),
      }),
    );
    expect(rows.map((row) => [row.port, row.status, row.canStop])).toEqual([
      [8084, 'not-running', undefined],
      [8090, 'not-running', undefined],
    ]);
  });
});

describe('merging Metro servers: strangers and refusals', () => {
  it('lists a Metro that no project knows as not added, and names its project folder', () => {
    const rows = mergeMetroServers(
      inputs({
        projects: [project('a', '/work/a')],
        scan: scan([[8085, '/work/other']], [[8085, 'node', 7]]),
      }),
    );
    expect(rows[0]).toMatchObject({
      origin: 'unregistered',
      projectRoot: '/work/other',
      canStop: true,
    });
    expect(rows[0]?.workspaceId).toBeUndefined();
  });

  it('shows what holds a reserved port when it is not a Metro, and offers no Stop', () => {
    const [row] = mergeMetroServers(
      inputs({
        projects: [project('a', '/work/a')],
        reservations: new Map([['a', 8086]]),
        scan: scan([], [[8086, 'postgres', 55]]),
      }),
    );
    expect(row).toMatchObject({ status: 'occupied', occupant: { name: 'postgres', pid: 55 } });
    expect(row?.canStop).toBeUndefined();
  });

  it('falls back to the process folder when the Metro sends no project header', () => {
    const [row] = mergeMetroServers(
      inputs({
        scan: {
          scannedAt: 1,
          running: new Map([[8088, {}]]),
          listeners: new Map([[8088, { pid: 2, name: 'node', cwd: '/work/legacy' }]]),
        },
      }),
    );
    expect(row?.projectRoot).toBe('/work/legacy');
  });

  it('offers Stop for every running Metro (checked again when stopping), and marks stalled ports', () => {
    const [unknown] = mergeMetroServers(inputs({ scan: scan([[8087]]) }));
    expect(unknown?.canStop).toBe(true);
    const [stalled] = mergeMetroServers(
      inputs({ scan: scan([[8087]], [[8087, 'node', 3]]), stalledPorts: new Set([8087]) }),
    );
    expect(stalled?.stopStalled).toBe(true);
  });
});

function stopDependencies(overrides: Partial<StopDependencies>): StopDependencies {
  return {
    probe: () => Promise.resolve({ running: true }),
    listener: () => Promise.resolve({ pid: 4312, name: 'node' }),
    kill: vi.fn(),
    wait: () => Promise.resolve(),
    graceMs: 1000,
    ...overrides,
  };
}

describe('stopping a Metro BKB did not start', () => {
  it('refuses to signal a process on a port that does not answer as Metro', async () => {
    const kill = vi.fn();
    const dependencies = stopDependencies({
      kill,
      probe: () => Promise.resolve({ running: false }),
      listener: () => Promise.resolve({ pid: 55, name: 'postgres' }),
    });
    await expect(stopMetroOnPort(8082, false, dependencies)).rejects.toThrow(
      'used by postgres (pid 55), not by a Metro',
    );
    expect(kill).not.toHaveBeenCalled();
  });

  it('stops a program that is not a Metro only under the PID the page showed', async () => {
    const kill = vi.fn();
    let held = true;
    const dependencies = stopDependencies({
      kill: (pid, signal) => {
        kill(pid, signal);
        held = false;
      },
      probe: () => Promise.resolve({ running: false }),
      listener: () => Promise.resolve(held ? { pid: 55, name: 'postgres' } : undefined),
    });
    await expect(stopMetroOnPort(8082, false, dependencies, 56)).rejects.toThrow('not by a Metro');
    expect(kill).not.toHaveBeenCalled();
    await expect(stopMetroOnPort(8082, false, dependencies, 55)).resolves.toBe('stopped');
    expect(kill).toHaveBeenCalledWith(55, 'SIGTERM');
  });

  it('refuses when the listening process cannot be identified', async () => {
    const kill = vi.fn();
    const dependencies = stopDependencies({ kill, listener: () => Promise.resolve(undefined) });
    await expect(stopMetroOnPort(8082, false, dependencies)).rejects.toThrow(
      'cannot stop that Metro safely',
    );
    expect(kill).not.toHaveBeenCalled();
  });

  it('sends SIGTERM to the listening PID and reports stopped once the port is free', async () => {
    const kill = vi.fn();
    let answers = 2;
    const dependencies = stopDependencies({
      kill,
      probe: () => Promise.resolve({ running: answers-- > 0 }),
    });
    expect(await stopMetroOnPort(8082, false, dependencies)).toBe('stopped');
    expect(kill).toHaveBeenCalledWith(4312, 'SIGTERM');
  });

  it('reports still running after the grace period, then SIGKILL on force', async () => {
    const kill = vi.fn();
    const dependencies = stopDependencies({ kill, graceMs: 500 });
    expect(await stopMetroOnPort(8082, false, dependencies)).toBe('still-running');
    await stopMetroOnPort(8082, true, dependencies);
    expect(kill).toHaveBeenLastCalledWith(4312, 'SIGKILL');
  });

  it('explains a permission error in a sentence with the command to run', async () => {
    const dependencies = stopDependencies({
      kill: () => {
        throw Object.assign(new Error('nope'), { code: 'EPERM' });
      },
    });
    await expect(stopMetroOnPort(8082, false, dependencies)).rejects.toThrow('kill 4312');
  });

  it('treats a port nobody uses as already stopped', async () => {
    const dependencies = stopDependencies({
      probe: () => Promise.resolve({ running: false }),
      listener: () => Promise.resolve(undefined),
    });
    expect(await stopMetroOnPort(8082, false, dependencies)).toBe('already-stopped');
  });
});

describe('scanning ports', () => {
  it('probes the range and extra ports, and looks up listeners only for answering or reserved ports', async () => {
    const listener = vi.fn((port: number) => Promise.resolve({ pid: port, name: 'node' }));
    const dependencies: ScanDependencies = {
      probe: (port) =>
        Promise.resolve(port === 8082 ? { running: true, projectRoot: '/r' } : { running: false }),
      listener,
    };
    const result = await scanMetroPorts([9000], dependencies, () => 5);
    expect([...result.running.keys()]).toEqual([8082]);
    expect(result.running.get(8082)).toEqual({ projectRoot: '/r' });
    expect(listener.mock.calls.map(([port]) => port).sort()).toEqual([8082, 9000]);
  });

  it('reads lsof output into a PID, a name and the command line, on macOS only', async () => {
    const run = vi.fn((file: string, args: string[]) => {
      if (file === 'ps') return Promise.resolve('node /app/cli.js start\n');
      return Promise.resolve(args.includes('cwd') ? 'p4312\nn/work/app\n' : 'p4312\ncnode\n');
    });
    expect(await listenerOnPort(8082, run, 'darwin')).toEqual({
      pid: 4312,
      name: 'node',
      command: 'node /app/cli.js start',
      cwd: '/work/app',
    });
    expect(await listenerOnPort(8082, run, 'linux')).toBeUndefined();
  });
});
