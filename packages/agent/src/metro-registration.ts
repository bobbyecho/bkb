import type { Project } from '@bkb/protocol';
import type { SessionStore } from './store';
import type { MetroConnections } from './metro';
import { assertMetroOwnership, metroEndpointKey, normalizeMetroEndpoint } from './metro-endpoint';
import { saveProjects } from './projects';

function findWorkspace(store: SessionStore, workspaceId: string): Project {
  const project = store.projects.get(workspaceId);
  if (!project) throw new Error('Workspace not found.');
  return project;
}

async function persistEndpoints(
  directory: string,
  store: SessionStore,
  project: Project,
  endpoints: string[],
): Promise<void> {
  const previous = project.metroEndpoints;
  project.metroEndpoints = endpoints;
  try {
    await saveProjects(directory, store);
  } catch (error) {
    project.metroEndpoints = previous;
    throw error;
  }
}

export async function attachRegisteredMetro(
  directory: string,
  store: SessionStore,
  connections: MetroConnections,
  workspaceId: string,
  address: string,
): Promise<void> {
  const project = findWorkspace(store, workspaceId);
  const endpoint = normalizeMetroEndpoint(address);
  assertMetroOwnership(store.projects.values(), project.workspaceId, endpoint);
  const endpoints = project.metroEndpoints.filter(
    (saved) => metroEndpointKey(saved) !== metroEndpointKey(endpoint),
  );
  await persistEndpoints(directory, store, project, [...endpoints, endpoint]);
  await connections.connect(project, endpoint);
}

export async function forgetRegisteredMetro(
  directory: string,
  store: SessionStore,
  connections: MetroConnections,
  workspaceId: string,
  address: string,
): Promise<void> {
  const project = findWorkspace(store, workspaceId);
  const endpoint = normalizeMetroEndpoint(address);
  await persistEndpoints(
    directory,
    store,
    project,
    project.metroEndpoints.filter(
      (saved) => metroEndpointKey(saved) !== metroEndpointKey(endpoint),
    ),
  );
  connections.closeEndpoint(workspaceId, endpoint);
}

// A Metro that answers on 127.0.0.1 or, failing that, on ::1 only.
async function listeningOnLoopback(
  endpoint: string,
  listening: (endpoint: string) => Promise<boolean>,
): Promise<boolean> {
  if (await listening(endpoint)) return true;
  const twin = new URL(endpoint);
  twin.hostname = '[::1]';
  return twin.hostname !== new URL(endpoint).hostname && listening(twin.origin);
}

// Registered endpoints nothing listens on any more (Metros from earlier sessions) are
// forgotten at startup; Connect registers the project's own Metro again when it runs.
export async function pruneIdleMetros(
  directory: string,
  store: SessionStore,
  listening: (endpoint: string) => Promise<boolean>,
): Promise<void> {
  let changed = false;
  for (const project of store.projects.values()) {
    const checks = await Promise.all(
      project.metroEndpoints.map(async (endpoint) => ({
        endpoint,
        live: await listeningOnLoopback(endpoint, listening),
      })),
    );
    const live = checks.filter((check) => check.live).map((check) => check.endpoint);
    if (live.length === project.metroEndpoints.length) continue;
    project.metroEndpoints = live;
    changed = true;
  }
  if (changed) await saveProjects(directory, store);
}
