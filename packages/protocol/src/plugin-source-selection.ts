import { z } from 'zod';
import { diagnosticIdSchema } from './diagnostics/common';

// The desktop asks to open the code behind one retained plugin event. It names the event; the
// path comes from what the agent kept, never from the renderer.
export const pluginSourceSelectionSchema = z.strictObject({
  workspaceId: diagnosticIdSchema,
  targetId: diagnosticIdSchema,
  runtimeInstanceId: diagnosticIdSchema,
  eventId: diagnosticIdSchema,
});
export type PluginSourceSelection = z.infer<typeof pluginSourceSelectionSchema>;
