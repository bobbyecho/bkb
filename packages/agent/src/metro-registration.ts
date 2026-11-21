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
