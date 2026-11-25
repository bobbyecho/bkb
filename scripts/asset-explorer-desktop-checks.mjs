import { expect } from '@playwright/test';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createAssetRegistry } = require('../packages/sdk/dist/assets.cjs');

const bridgeConfig = (project, snapshot) => ({
  projectId: project.id,
  token: project.token,
  connection: { endpoint: snapshot.endpoint },
  app: { id: 'assets-bridge', name: 'Assets bridge smoke runtime' },
});

export async function checkAssetExplorerBridge(page) {
  const snapshot = await page.evaluate(() => window.bkb.snapshot());
  const project = snapshot.projects[0];
  const server = createServer((request, response) => {
    response.end(
      JSON.stringify(
        request.url.startsWith('/json/list')
          ? []
          : [{ name: 'bridge', type: 'png', files: ['/metadata-only/bridge.png'], scales: [1] }],
      ),
    );
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const endpoint = 'http://127.0.0.1:' + server.address().port;
  const request = (action) =>
    page.evaluate((action) => window.bkb.assetExplorer.request(action), action);
  const registry = createAssetRegistry({ enabled: true, config: bridgeConfig(project, snapshot) });
  try {
    await page.evaluate(({ workspaceId, endpoint }) => window.bkb.addMetro(workspaceId, endpoint), {
      workspaceId: project.workspaceId,
      endpoint,
    });
    await request({
      operation: 'collect',
      workspaceId: project.workspaceId,
      endpoint,
      entry: 'index',
      platform: 'android',
    });
    const state = () => request({ operation: 'state', workspaceId: project.workspaceId });
    await expect
      .poll(
        async () =>
          (await state()).inventories.find((item) => item.source === 'metro-graph')?.status,
      )
      .toBe('ready');
    const inventory = (await state()).inventories.find((item) => item.source === 'metro-graph');
    await checkGraphPage(request, project.workspaceId, inventory);
    await expect.poll(() => registry.getConnectionState()).toBe('connected');
    expect(
      registry.register([
        { id: 'bridge-runtime', name: 'bridge-runtime', type: 'png', scales: [1] },
      ]),
    ).toBe(true);
    await expect
      .poll(
        async () =>
          (await state()).inventories.find((item) => item.source === 'runtime-registration')
            ?.entryCount,
      )
      .toBe(1);
    await page.evaluate(
      ({ workspaceId, endpoint }) => window.bkb.removeMetro(workspaceId, endpoint),
      { workspaceId: project.workspaceId, endpoint },
    );
    await expect
      .poll(
        async () => (await state()).inventories.find((item) => item.id === inventory.id)?.status,
      )
      .toBe('disconnected');
    registry.disconnect();
    await expect
      .poll(
        async () =>
          (await state()).inventories.find((item) => item.source === 'runtime-registration')
            ?.status,
      )
      .toBe('disconnected');
  } finally {
    registry.disconnect();
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
}
async function checkGraphPage(request, workspaceId, inventory) {
  const result = await request({
    operation: 'page',
    workspaceId,
    inventoryId: inventory.id,
    generation: inventory.generation,
    offset: 0,
  });
  expect(result.page.entries[0]).toMatchObject({ name: 'bridge.png', byteBasis: 'unavailable' });
}
