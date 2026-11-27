import { defaultNavigationPreferences, matchesSourceShortcut } from '@bkb/protocol';
import { dialog } from 'electron';
import type { BrowserWindow } from 'electron';
import { z } from 'zod';
import type { NavigationSettingsStore } from './navigation-settings';

type RegisterHandler = (channel: string, operation: (input: unknown) => unknown) => void;

export function registerNavigationIpc(
  handle: RegisterHandler,
  window: BrowserWindow,
  settings: NavigationSettingsStore,
): void {
  let settingsRevision = 0;
  let preferences = defaultNavigationPreferences(process.platform === 'darwin');
  void settings
    .read()
    .then((state) => {
      if (settingsRevision === 0) preferences = state.preferences;
    })
    .catch(() => undefined);
  let captureOwner: string | undefined;
  handle('bkb:navigation-settings', () => settings.read());
  handle('bkb:save-navigation-settings', async (input) => {
    settingsRevision++;
    preferences = await settings.save(input);
    return preferences;
  });
  handle('bkb:shortcut-capture', (input) => {
    const { owner, enabled } = z
      .object({ owner: z.string().min(1).max(128), enabled: z.boolean() })
      .strict()
      .parse(input);
    if (enabled) captureOwner = owner;
    else if (captureOwner === owner) captureOwner = undefined;
    window.webContents.setIgnoreMenuShortcuts(captureOwner !== undefined);
  });
  handle('bkb:choose-editor-executable', async () => {
    const result = await dialog.showOpenDialog(window, {
      title: 'Choose the editor CLI executable',
      properties: ['openFile'],
    });
    return result.canceled ? null : (result.filePaths[0] ?? null);
  });
  const releaseCapture = (): void => {
    captureOwner = undefined;
    if (!window.webContents.isDestroyed()) window.webContents.setIgnoreMenuShortcuts(false);
  };
  window.webContents.on('before-input-event', (event, input) => {
    if (captureOwner) return;
    const shortcut = preferences.refreshShortcut;
    const matches =
      !!shortcut &&
      matchesSourceShortcut(shortcut, {
        kind: 'keyboard',
        code: input.code,
        altKey: input.alt,
        ctrlKey: input.control,
        metaKey: input.meta,
        shiftKey: input.shift,
      });
    const shellReload =
      input.code === 'F5' ||
      ((input.meta || input.control) && !input.shift && input.code === 'KeyR');
    if (!matches && !shellReload) return;
    event.preventDefault();
    if (matches && input.type === 'keyDown' && !input.isAutoRepeat)
      window.webContents.send('bkb:refresh-shortcut');
  });
  window.on('blur', releaseCapture);
  window.webContents.on('did-start-navigation', releaseCapture);
}
