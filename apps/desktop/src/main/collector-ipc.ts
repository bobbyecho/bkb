import { dialog, ipcMain } from 'electron';
import type { BrowserWindow } from 'electron';
import { z } from 'zod';
import { nativeActionSchema, eventScopeSchema, capturePausedSchema } from '@bkb/protocol';
import type { AgentClient } from './agent-client';
export function registerCollectorIpc(
  handle: (channel: string, operation: (input: unknown) => unknown) => void,
  window: BrowserWindow,
  agent: AgentClient,
): void {
  handle('bkb:native-action', (input) =>
    agent.request({ type: 'native-action', ...nativeActionSchema.parse(input) }),
  );
  handle('bkb:clear-events', (input) =>
    agent.request({ type: 'clear-events', ...eventScopeSchema.parse(input) }),
  );
  handle('bkb:capture-pause', (input) =>
    agent.request({
      type: 'capture-pause',
      ...z.strictObject({ ...capturePausedSchema.shape, paused: z.boolean() }).parse(input),
    }),
  );
  const sourceSchema = z.strictObject({
    workspaceId: z.string().min(1).max(256),
    endpoint: z.string().max(2048),
  });
  handle('bkb:attach-metro-output', async (input) => {
    const source = sourceSchema.parse(input);
    const choice = await dialog.showOpenDialog(window, {
      title: 'Choose BKB Metro reporter output',
      properties: ['openFile'],
      filters: [{ name: 'Metro reporter JSON lines', extensions: ['jsonl'] }],
    });
    const file = choice.filePaths[0];
    return choice.canceled || !file
      ? null
      : agent.request({ type: 'attach-metro-output', ...source, file });
  });
  handle('bkb:detach-metro-output', (input) =>
    agent.request({ type: 'detach-metro-output', ...sourceSchema.parse(input) }),
  );
  window.once('closed', () => {
    for (const name of [
      'native-action',
      'clear-events',
      'attach-metro-output',
      'detach-metro-output',
    ])
      ipcMain.removeHandler('bkb:' + name);
  });
}
