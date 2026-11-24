import { mkdirSync } from 'node:fs';
import { app, BrowserWindow, Menu, net, protocol, screen, session } from 'electron';
import { join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { AgentClient } from './agent-client';
import { withToolPath } from '../../../../packages/agent/src/tool-paths';
import { registerIpc } from './ipc';
import { NavigationSettingsStore } from './navigation-settings';
import { minimumSize, restoredBounds } from './window-bounds';
import { WindowStateStore } from './window-state';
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

// `pnpm dev` points BKB_DEV_URL at the Vite dev server. The window still loads bkb://app/, so
// origin checks stay the same; the handler forwards requests and loosens the page's policy
// just enough for hot reload (inline refresh preamble, injected styles, one WebSocket).
async function fromDevServer(request: Request, devUrl: string): Promise<Response> {
  const address = new URL(request.url);
  const response = await net.fetch(devUrl + address.pathname + address.search);
  if (!(response.headers.get('content-type') ?? '').includes('text/html')) return response;
  const socket = 'ws://' + new URL(devUrl).host;
  const html = (await response.text())
    .replace("script-src 'self'", "script-src 'self' 'unsafe-inline'")
    .replace("style-src 'self'", "style-src 'self' 'unsafe-inline'")
    .replace("connect-src 'none'", 'connect-src ' + socket);
  return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } });
}

function registerAssets(): void {
  const root = resolve(__dirname, 'renderer');
  const devUrl = process.env.BKB_DEV_URL;
  protocol.handle('bkb', (request) => {
    const address = new URL(request.url);
    if (devUrl && address.hostname === 'app') return fromDevServer(request, devUrl);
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

// Saves the normal bounds after the user stops moving or resizing the window.
function rememberBounds(window: BrowserWindow, store: WindowStateStore): void {
  let timer: NodeJS.Timeout | undefined;
  const save = (): void => {
    if (!window.isDestroyed() && !window.isFullScreen()) store.save(window.getNormalBounds());
  };
  const schedule = (): void => {
    clearTimeout(timer);
    timer = setTimeout(save, 500);
  };
  window.on('resize', schedule);
  window.on('move', schedule);
  window.on('close', save);
}

async function createWindow(): Promise<void> {
  const directory = process.env.BKB_DATA_DIR ?? app.getPath('userData');
  agent = new AgentClient(directory);
  await agent.ready;
  const windowState = new WindowStateStore(directory);
  const primary = screen.getPrimaryDisplay().workArea;
  const bounds = restoredBounds(
    windowState.load(),
    screen.getAllDisplays().map((display) => display.workArea),
    primary,
  );
  const floor = minimumSize(primary);
  const window = new BrowserWindow({
    title: 'Dev Tools',
    // The header doubles as the macOS title bar.
    ...(process.platform === 'darwin'
      ? // y centres the window buttons in the 56px header (--toolbar-height).
        { titleBarStyle: 'hiddenInset' as const, trafficLightPosition: { x: 16, y: 22 } }
      : {}),
    ...bounds,
    // Smokes that exercise narrow layouts set BKB_WINDOW_MIN=0.
    minWidth: process.env.BKB_WINDOW_MIN === '0' ? 320 : floor.width,
    minHeight: process.env.BKB_WINDOW_MIN === '0' ? 240 : floor.height,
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
  agent.onEvents = () => {
    if (!window.isDestroyed()) window.webContents.send('bkb:events');
  };
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event) => event.preventDefault());
  window.webContents.on('zoom-changed', () => {
    if (window.webContents.getZoomFactor() < 1) window.webContents.setZoomFactor(1);
  });
  rememberBounds(window, windowState);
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
