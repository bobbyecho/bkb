import { ipcMain } from 'electron';
import type { BrowserWindow } from 'electron';
import { join } from 'node:path';
import { z } from 'zod';
import { previewRequestSchema } from '@bkb/protocol';
import type { AgentClient } from './agent-client';
import { LiveService, openLiveBackend } from './live-service';
import { SCRCPY_VERSION } from './scrcpy-protocol';

export function registerLiveIpc(
  handle: (channel: string, operation: (input: unknown) => unknown) => void,
  window: BrowserWindow,
  agent: AgentClient,
): void {
  const files = {
    protos: join(__dirname, 'protos'),
    scrcpy: join(__dirname, 'scrcpy', 'scrcpy-server-v' + SCRCPY_VERSION),
  };
  const live = new LiveService(
    () => agent.request({ type: 'snapshot' }),
    (device, width) => openLiveBackend(device, width, files),
  );
  const width = z.number().int().min(120).max(4096);
  handle('bkb:live-start', (input) => {
    const fields = z.strictObject({ scope: previewRequestSchema, width }).parse(input);
    return live.start(fields.scope, fields.width);
  });
  handle('bkb:live-bind', (input) => {
    const fields = z.strictObject({ scope: previewRequestSchema, width }).parse(input);
    return live.bind(fields.scope, fields.width);
  });
  handle('bkb:live-mirror', (input) => {
    const fields = z.strictObject({ deviceId: z.string().min(1).max(128), width }).parse(input);
    return live.mirror(fields.deviceId, fields.width);
  });
  handle('bkb:live-frame', (input) => live.frame(z.number().int().min(0).parse(input)));
  handle('bkb:live-input', (input) => live.input(input));
  handle('bkb:live-resize', (input) => live.resize(width.parse(input)));
  handle('bkb:live-stop', () => live.stop());
  window.webContents.on('render-process-gone', () => live.stop());
  // Minimize and Cmd+H hide the window and the mirror pauses with it. macOS reports these
  // events out of order (hiding the app emits show; showing it emits focus, hide, then show),
  // so each event only schedules one look at the window's real state.
  let pending: ReturnType<typeof setTimeout> | undefined;
  const sync = (): void => {
    clearTimeout(pending);
    pending = setTimeout(() => {
      if (window.isDestroyed()) return;
      if (window.isVisible() && !window.isMinimized()) void live.resume().catch(() => undefined);
      else live.pause();
    }, 150);
  };
  window.on('hide', sync);
  window.on('show', sync);
  window.on('minimize', sync);
  window.on('restore', sync);
  window.on('focus', sync);
  window.once('closed', () => {
    clearTimeout(pending);
    live.stop();
    for (const name of ['start', 'bind', 'mirror', 'frame', 'input', 'resize', 'stop'])
      ipcMain.removeHandler(`bkb:live-${name}`);
  });
}
