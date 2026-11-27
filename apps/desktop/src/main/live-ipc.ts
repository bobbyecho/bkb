import { ipcMain } from 'electron';
import type { BrowserWindow, IpcMainEvent } from 'electron';
import { join } from 'node:path';
import { z } from 'zod';
import { previewRequestSchema } from '@bkb/protocol';
import type { AgentClient } from './agent-client';
import { LiveFramePump } from './live-frame-pump';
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
    // Input is validated against bindings only, so the event buffer is left out.
    () => agent.request({ type: 'snapshot', withoutEvents: true }),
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
  handle('bkb:live-input', (input) => live.input(input));
  handle('bkb:live-resize', (input) => live.resize(width.parse(input)));
  handle('bkb:live-stop', () => live.stop());
  registerFramePush(window, live);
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
    for (const name of ['start', 'bind', 'mirror', 'input', 'resize', 'stop'])
      ipcMain.removeHandler(`bkb:live-${name}`);
  });
}

// The renderer subscribes while a mirror is on screen; frames are pushed and acknowledged.
function registerFramePush(window: BrowserWindow, live: LiveService): void {
  const pump = new LiveFramePump(
    (after) => live.frame(after),
    (frame) => {
      if (!window.isDestroyed()) window.webContents.send('bkb:live-frame', frame);
    },
  );
  const fromWindow = (event: IpcMainEvent): boolean => event.sender === window.webContents;
  const listen = (channel: string, action: () => void): void => {
    ipcMain.on(channel, (event) => {
      if (fromWindow(event)) action();
    });
  };
  listen('bkb:live-subscribe', () => pump.start());
  listen('bkb:live-unsubscribe', () => pump.stop());
  listen('bkb:live-ack', () => pump.acknowledge());
  window.webContents.on('render-process-gone', () => pump.stop());
  window.once('closed', () => {
    pump.stop();
    for (const name of ['subscribe', 'unsubscribe', 'ack'])
      ipcMain.removeAllListeners(`bkb:live-${name}`);
  });
}
