import { z } from 'zod';
import { editorPreferencesSchema, logSourceRequestSchema } from '@bkb/protocol';
import { LogSourceService } from './log-source';
import type { AgentClient } from './agent-client';
import type { NavigationSettingsStore } from './navigation-settings';
export function registerLogSourceIpc(
  handle: (channel: string, operation: (input: unknown) => unknown) => void,
  agent: AgentClient,
  settings: NavigationSettingsStore,
): void {
  const source = new LogSourceService(
    () => agent.request({ type: 'snapshot' }),
    (id) => settings.editorFor(id),
  );
  handle('bkb:log-source', (input) => source.inspect(logSourceRequestSchema.parse(input)));
  handle('bkb:open-log-source', (input) => source.open(z.string().uuid().parse(input)));
  handle('bkb:project-editor', async (input) => {
    const choice = z
      .strictObject({
        workspaceId: z.string().min(1).max(256),
        editor: editorPreferencesSchema.nullable(),
      })
      .parse(input);
    if (
      !(await agent.request({ type: 'snapshot' })).projects.some(
        (project) => project.workspaceId === choice.workspaceId,
      )
    )
      throw new Error('Select a registered workspace.');
    await settings.saveProjectEditor(choice.workspaceId, choice.editor);
  });
}
