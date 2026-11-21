const { app, BrowserWindow } = require('electron');
const { join, isAbsolute } = require('node:path');

process.on('uncaughtException', (error) => {
  console.error(error);
  app.exit(1);
});
const directory = process.env.BKB_PREVIEW_DATA_DIR;
if (!directory || !isAbsolute(directory))
  throw new Error('An absolute preview data directory is required.');
app.setPath('userData', directory);
app
  .whenReady()
  .then(async () => {
    const window = new BrowserWindow({
      width: 1050,
      height: 900,
      title: 'BKB Android inspector feasibility',
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
    });
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    window.webContents.on('will-navigate', (event) => event.preventDefault());
    await window.loadFile(join(__dirname, 'index.html'));
  })
  .catch((error) => {
    console.error(error);
    app.exit(1);
  });
app.on('window-all-closed', () => app.quit());
