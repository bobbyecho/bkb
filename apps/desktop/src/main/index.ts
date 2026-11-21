import { mkdirSync } from 'node:fs';
import { app, BrowserWindow, Menu, net, protocol, session } from 'electron';
import { join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { AgentClient } from './agent-client';
import { withToolPath } from '../../../../packages/agent/src/tool-paths';
import { registerIpc } from './ipc';
import { NavigationSettingsStore } from './navigation-settings';
import { AssetsWorkbench } from '../../../../packages/agent/src/assets/workbench';

// Finder/.dmg launches get launchd's minimal PATH; add Android SDK tool locations once so
// this process and the agent (which inherits the environment) resolve `adb`.
process.env.PATH = withToolPath(process.env);

const dataDirectoryOverride = process.env.BKB_DATA_DIR;
if (dataDirectoryOverride) {
  const directory = resolve(dataDirectoryOverride);
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  app.setPath('userData', directory);
  app.setPath('sessionData', directory);
}

protocol.registerSchemesAsPrivileged([
  { scheme: 'bkb', privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);
let agent: AgentClient | undefined;
let closing = false;
let assets: AssetsWorkbench | undefined;

function registerAssets(): void {
  const root = resolve(__dirname, 'renderer');
  protocol.handle('bkb', (request) => {
    const address = new URL(request.url);
    const file = resolve(
      root,
      '.' + decodeURIComponent(address.pathname === '/' ? '/index.html' : address.pathname),
    );
    const location = relative(root, file);
    if (address.hostname !== 'app' || location.startsWith('..'))
      return new Response('Forbidden', { status: 403 });
    return net.fetch(pathToFileURL(file).toString());
  });
}

async function createWindow(): Promise<void> {
  const directory = process.env.BKB_DATA_DIR ?? app.getPath('userData');
  agent = new AgentClient(directory);
  await agent.ready;
  const window = new BrowserWindow({
    title: 'Dev Tools',
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 640,
    show: false,
    backgroundColor: '#FAFAFA',
    webPreferences: {
      preload: join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  const activeAgent = agent;
  assets = new AssetsWorkbench(
    join(directory, 'asset-jobs'),
    join(__dirname, 'assets-analyze.cjs'),
    async (workspaceId) =>
      (await activeAgent.request({ type: 'snapshot' })).projects.find(
        (project) => project.workspaceId === workspaceId,
      ),
  );
  registerIpc(
    window,
    agent,
    new NavigationSettingsStore(directory, process.platform === 'darwin'),
    assets,
  );
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event) => event.preventDefault());
  window.webContents.on('zoom-changed', () => {
    if (window.webContents.getZoomFactor() < 1) window.webContents.setZoomFactor(1);
  });
  await window.loadURL('bkb://app/');
  window.showInactive();
}

app
  .whenReady()
  .then(async () => {
    registerAssets();
    if (process.platform === 'darwin') app.dock?.setIcon(join(__dirname, 'app-icon.png'));
    Menu.setApplicationMenu(
      Menu.buildFromTemplate([
        { role: 'appMenu' },
        { role: 'editMenu' },
        {
          label: 'View',
          submenu: [
            { role: 'toggleDevTools' },
            { type: 'separator' },
            { role: 'resetZoom' },
            { role: 'zoomIn' },
            { role: 'zoomOut' },
            { type: 'separator' },
            { role: 'togglefullscreen' },
          ],
        },
        { role: 'windowMenu' },
      ]),
    );
    await createWindow();
  })
  .catch((error: unknown) => {
    console.error(error);
    app.quit();
  });

app.on('window-all-closed', () => app.quit());
app.on('before-quit', (event) => {
  if (closing || !agent) return;
  event.preventDefault();
  closing = true;
  session.defaultSession.flushStorageData();
  Promise.all([agent.close(), assets?.close()])
    .finally(() => app.quit())
    .catch((error: unknown) => console.error(error));
});
