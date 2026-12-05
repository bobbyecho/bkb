import { createServer } from 'node:http';
import type { ServerResponse } from 'node:http';
import { SessionStore } from '../packages/agent/src/store';
import { fixtureProject } from './project-harness';

export function graphAsset(name = 'logo') {
  return {
    name,
    type: 'png',
    files: ['/project/' + name + '.png', '/project/' + name + '@2x.png'],
    scales: [1, 2],
    width: 24,
    height: 24,
  };
}
export async function assetGraphServer(
  body: unknown = [graphAsset()],
  hold = false,
  redirect = false,
) {
  const pending: ServerResponse[] = [];
  const urls: string[] = [];
  const server = createServer((request, response) => {
    urls.push(request.url ?? '');
    if (redirect) {
      response.writeHead(302, { location: '/redirected' });
      response.end();
      return;
    }
    if (hold) pending.push(response);
    else response.end(JSON.stringify(body));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Missing server address.');
  const endpoint = 'http://127.0.0.1:' + address.port;
  const store = new SessionStore();
  const project = { ...fixtureProject(), metroEndpoints: [endpoint] };
  store.projects.set(project.workspaceId, project);
  return {
    store,
    project,
    endpoint,
    urls,
    collect: () =>
      store.assetExplorer.request({
        operation: 'collect',
        workspaceId: project.workspaceId,
        endpoint,
        entry: 'index.js',
        platform: 'android',
      }),
    state: () =>
      store.assetExplorer.request({ operation: 'state', workspaceId: project.workspaceId })
        .inventories,
    release: () => {
      for (const response of pending.splice(0)) response.end(JSON.stringify(body));
    },
    close: async () => {
      store.assetExplorer.close();
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}
