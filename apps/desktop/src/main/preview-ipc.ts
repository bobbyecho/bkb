import { InspectorNavigation } from './inspector-navigation';
import type { NavigationSettingsStore } from './navigation-settings';
import { InspectorService } from './inspector-service';
import { inspectionPointSchema } from '@bkb/protocol';
import { ipcMain } from 'electron';
import { z } from 'zod';
import { previewRequestSchema } from '@bkb/protocol';
import type { BrowserWindow } from 'electron';
import type { AgentClient } from './agent-client';
import { PreviewService } from './preview-service';
export function registerPreviewIpc(
  handle: (channel: string, operation: (input: unknown) => unknown) => void,
  window: BrowserWindow,
  agent: AgentClient,
  settings: NavigationSettingsStore,
): void {
  const preview = new PreviewService(() => agent.request({ type: 'snapshot' }));
  const inspector = new InspectorService(
    () => agent.request({ type: 'snapshot' }),
    (request) => agent.inspect(request),
    preview,
    undefined,
    undefined,
    new InspectorNavigation((id) => settings.editorFor(id)),
  );
  handle('bkb:inspection-prepare', (input) => inspector.prepare(previewRequestSchema.parse(input)));
  handle('bkb:inspection-select', (input) => inspector.select(inspectionPointSchema.parse(input)));
  handle('bkb:inspection-source', (input) => inspector.openSource(z.uuid().parse(input)));
  handle('bkb:inspection-open', (input) => inspector.openAt(inspectionPointSchema.parse(input)));
  handle('bkb:inspection-close', () => inspector.close());
  handle('bkb:inspection-live', (input) => inspector.startLive(previewRequestSchema.parse(input)));
  handle('bkb:inspection-hover', (input) => inspector.hover(inspectionPointSchema.parse(input)));
  const close = (): void => {
    inspector.close();
    preview.close();
  };
  handle('bkb:preview-start', (input) => preview.start(previewRequestSchema.parse(input)));
  handle('bkb:preview-frame', (input) => preview.frame(z.uuid().parse(input)));
  handle('bkb:preview-stop', (input) => preview.stop(z.uuid().parse(input)));
  window.webContents.on('did-start-navigation', (_event, _url, _inPlace, mainFrame) => {
    if (mainFrame) close();
  });
  window.webContents.on('render-process-gone', () => close());
  // A hidden window stops only the screenshot capture. The inspector session is plain state:
  // closing it here made every return to BKB (macOS also emits hide when focus moves, for
  // example after Jump to code opens the editor) prepare Inspect again for seconds.
  window.on('minimize', () => preview.close());
  window.on('hide', () => preview.close());
  window.once('closed', () => {
    close();
    for (const operation of ['prepare', 'select', 'close', 'source', 'live', 'hover'])
      ipcMain.removeHandler(`bkb:inspection-${operation}`);
    for (const operation of ['start', 'frame', 'stop'])
      ipcMain.removeHandler(`bkb:preview-${operation}`);
  });
}
