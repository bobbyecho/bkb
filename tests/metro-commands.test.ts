import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PairingFileState, Project } from '../packages/protocol/src/models';
import { moveMetroPort, scanMetro, stopMetro } from '../packages/agent/src/metro-commands';
import type { MetroCommandContext } from '../packages/agent/src/metro-commands';
import { SessionStore } from '../packages/agent/src/store';
import type { StopDependencies } from '../packages/agent/src/metro-stop';

const cleanup: Array<() => Promise<void>> = [];
afterEach(async () => {
  for (const step of cleanup.splice(0)) await step();
});

async function folder(): Promise<Project> {
  const root = await mkdtemp(join(tmpdir(), 'bkb-metro-'));
  cleanup.push(() => rm(root, { recursive: true, force: true }));
  await writeFile(
    join(root, 'bkb.config.json'),
    JSON.stringify({ projectId: 'a', metro: { port: 8081 }, app: { id: 'com.a.app' } }),
  );
  return {
    id: 'a',
    workspaceId: 'a',
    name: 'a',
    root,
    framework: 'react-native',
    reactNativeVersion: '0.70.15',
    token: 'token',
    metroEndpoints: [],
  };
}

function context(store: SessionStore, stopOwn = vi.fn()): MetroCommandContext {
  return {
    store,
    stopOwnMetro: stopOwn,
    rememberPairing: (workspaceId: string, state: PairingFileState) =>
      store.pairingFiles.set(workspaceId, state),
    takenPorts: () => new Set(),
  };
}

const idleStop = (running: () => boolean): StopDependencies => ({
  probe: () => Promise.resolve({ running: running() }),
  listener: () => Promise.resolve(running() ? { pid: 1, name: 'node' } : undefined),
  kill: vi.fn(),
  wait: () => Promise.resolve(),
  graceMs: 500,
});

describe('Metro page commands', () => {
  it('stops a Metro BKB started through its own service and drops it from the list', async () => {
    const store = new SessionStore();
    store.metroProcesses.set('a', { workspaceId: 'a', port: 8082, status: 'running' });
    const stopOwn = vi.fn(() => store.metroProcesses.delete('a'));
    await stopMetro(
      context(store, stopOwn),
      8082,
      false,
      idleStop(() => false),
    );
    expect(stopOwn).toHaveBeenCalledWith('a');
    expect(store.metroProcesses.size).toBe(0);
    expect(store.metroStalled.size).toBe(0);
  });

  it('marks a Metro that ignores SIGTERM so the page can offer Force stop', async () => {
    const store = new SessionStore();
    await stopMetro(
      context(store),
      8083,
      false,
      idleStop(() => true),
    );
    expect(store.metroStalled.has(8083)).toBe(true);
    expect(store.snapshot().notices.at(-1)).toContain('Force stop');
    await stopMetro(
      context(store),
      8083,
      true,
      idleStop(() => false),
    );
    expect(store.metroStalled.has(8083)).toBe(false);
  });

  it('forgets an attached external Metro entry once that Metro is stopped', async () => {
    const store = new SessionStore();
    store.metroProcesses.set('a', { workspaceId: 'a', port: 8084, status: 'external' });
    await stopMetro(
      context(store),
      8084,
      false,
      idleStop(() => false),
    );
    expect(store.metroProcesses.size).toBe(0);
  });

  it('keeps the scan in the store and clears stalled ports that stopped answering', async () => {
    const store = new SessionStore();
    store.metroStalled.add(8090);
    await scanMetro(context(store), {
      probe: (port) => Promise.resolve({ running: port === 8082 }),
      listener: () => Promise.resolve(undefined),
    });
    expect(store.metroScan?.running.has(8082)).toBe(true);
    expect(store.metroStalled.size).toBe(0);
    expect(store.snapshot().metroServers?.some((row) => row.port === 8082)).toBe(true);
  });

  it("moves a project's Metro port, but not while BKB runs its Metro", async () => {
    const store = new SessionStore();
    const project = await folder();
    store.projects.set(project.workspaceId, project);
    store.pairingFiles.set('a', { workspaceId: 'a', status: 'current', metroPort: 8081 });
    await moveMetroPort(context(store), project);
    const saved = JSON.parse(await readFile(join(project.root, 'bkb.config.json'), 'utf8')) as {
      metro: { port: number };
    };
    expect(saved.metro.port).not.toBe(8081);
    store.metroProcesses.set('a', { workspaceId: 'a', port: saved.metro.port, status: 'running' });
    await expect(moveMetroPort(context(store), project)).rejects.toThrow('Stop this project');
  });
});
