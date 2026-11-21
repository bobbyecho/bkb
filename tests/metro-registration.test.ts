import { afterEach, expect, it } from 'vitest';
import { mkdtemp, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { SessionStore } from '../packages/agent/src/store';
import { MetroConnections } from '../packages/agent/src/metro';
import { loadProjects } from '../packages/agent/src/projects';
import {
  attachRegisteredMetro,
  forgetRegisteredMetro,
} from '../packages/agent/src/metro-registration';
import { normalizeMetroEndpoint } from '../packages/agent/src/metro-endpoint';
import { matchesSelectedMetro } from '../apps/desktop/src/renderer/selection-filters';
import { metroHarness, workspace } from './metro-harness';

const directories: string[] = [];
afterEach(async () => {
  for (const directory of directories.splice(0))
    await rm(directory, { recursive: true, force: true });
});

async function storage() {
  const directory = await mkdtemp(join(tmpdir(), 'bkb-metro-'));
  directories.push(directory);
  return directory;
}

it('normalizes local origins and rejects unsupported paths, credentials, and remote hosts', () => {
  for (const host of ['localhost', '127.0.0.1', '[::1]'])
    expect(normalizeMetroEndpoint(`http://${host}:8081/`)).toBe(`http://${host}:8081`);
  for (const address of [
    'file:///tmp/app',
    'http://localhost:8081/path',
    'http://localhost:8081/?token=x',
    'http://user:password@localhost:8081',
    'http://localhost:8081/#x',
    'https://other.example',
  ])
    expect(() => normalizeMetroEndpoint(address)).toThrow();
});

it('keeps an offline endpoint across restart without automatically attaching or losing credentials', async () => {
  const directory = await storage();
  const server = await metroHarness('offline bundler');
  await server.close();
  const store = new SessionStore();
  const project = workspace('offline-workspace');
  store.projects.set(project.workspaceId, project);
  const connections = new MetroConnections(store);
  try {
    await expect(
      attachRegisteredMetro(
        directory,
        store,
        connections,
        project.workspaceId,
        server.endpoint.replace('127.0.0.1', 'localhost'),
      ),
    ).rejects.toThrow('Could not attach Metro');
    const restarted = new SessionStore();
    await loadProjects(directory, restarted);
    expect(restarted.projects.get(project.workspaceId)).toEqual(project);
    expect(project.metroEndpoints).toEqual([server.endpoint.replace('127.0.0.1', 'localhost')]);
    expect(restarted.targets.size).toBe(0);
    expect((await stat(join(directory, 'projects.json'))).mode & 0o777).toBe(0o600);
  } finally {
    connections.close();
  }
});

it('forgets only the selected bundler and persists the remaining connection configuration', async () => {
  const directory = await storage();
  const first = await metroHarness('first registered Metro');
  const second = await metroHarness('second registered Metro');
  const store = new SessionStore();
  const project = workspace('registered-workspace');
  store.projects.set(project.workspaceId, project);
  const connections = new MetroConnections(store);
  try {
    await attachRegisteredMetro(directory, store, connections, project.workspaceId, first.endpoint);
    await attachRegisteredMetro(
      directory,
      store,
      connections,
      project.workspaceId,
      second.endpoint,
    );
    await expect.poll(() => store.snapshot().events.length).toBe(2);
    await forgetRegisteredMetro(directory, store, connections, project.workspaceId, first.endpoint);
    await second.sendLog('remaining runtime');
    expect(store.snapshot().events.at(-1)?.name).toBe('remaining runtime');
    expect(
      [...store.targets.values()].filter((target) => target.status === 'connected'),
    ).toHaveLength(1);
    const restarted = new SessionStore();
    await loadProjects(directory, restarted);
    expect(restarted.projects.get(project.workspaceId)?.metroEndpoints).toEqual([second.endpoint]);
    expect((await fetch(first.endpoint + '/json/list')).ok).toBe(true);
  } finally {
    connections.close();
    await first.close();
    await second.close();
  }
});

it('rolls back a failed registration save before making any network request', async () => {
  const directory = await storage();
  const blocked = join(directory, 'not-a-directory');
  await writeFile(blocked, 'preserve');
  const server = await metroHarness('must not attach');
  const store = new SessionStore();
  const project = workspace('save-failure');
  store.projects.set(project.workspaceId, project);
  const connections = new MetroConnections(store);
  try {
    await expect(
      attachRegisteredMetro(blocked, store, connections, project.workspaceId, server.endpoint),
    ).rejects.toThrow();
    expect(project.metroEndpoints).toEqual([]);
    expect(server.discoveryCount()).toBe(0);
  } finally {
    connections.close();
    await server.close();
  }
});

it('keeps SDK runtimes without Metro evidence separate from a selected endpoint', () => {
  const target = {
    id: 'runtime',
    projectId: 'project',
    workspaceId: 'workspace',
    runtimeInstanceId: 'generation',
    appId: 'app',
    name: 'Runtime',
    source: 'sdk' as const,
    status: 'connected' as const,
  };
  expect(matchesSelectedMetro(target, 'all')).toBe(true);
  expect(matchesSelectedMetro(target, 'unbound')).toBe(true);
  expect(matchesSelectedMetro(target, 'http://127.0.0.1:8081')).toBe(false);
  expect(
    matchesSelectedMetro(
      { ...target, metroEndpoint: 'http://127.0.0.1:8081' },
      'http://127.0.0.1:8081',
    ),
  ).toBe(true);
  expect(matchesSelectedMetro(undefined, 'http://127.0.0.1:8081')).toBe(false);
});
