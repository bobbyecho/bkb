import { pluginPayloadSchema } from './diagnostics/plugin-payloads';
import { isPluginChannel } from './plugin-channels';
import type { PluginSourceSelection } from './plugin-source-selection';
import type { AgentSnapshot, Project } from './models';

interface Location {
  file: string;
  line: number;
  column: number;
}

function field(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)[key]
    : undefined;
}

// A store update carries its source; a query row carries it inside `row`.
function locationOf(payload: unknown): Location | undefined {
  const source = field(payload, 'source') ?? field(field(payload, 'row'), 'source');
  const file = field(source, 'file');
  const line = field(source, 'line');
  const column = field(source, 'column');
  return typeof file === 'string' && typeof line === 'number' && typeof column === 'number'
    ? { file, line, column }
    : undefined;
}

export function resolvePluginSource(
  snapshot: AgentSnapshot,
  selection: PluginSourceSelection,
): { project: Project; source: Location } {
  const project = snapshot.projects.find((item) => item.workspaceId === selection.workspaceId);
  const event = snapshot.events.find(
    (item) =>
      item.eventId === selection.eventId &&
      item.workspaceId === selection.workspaceId &&
      item.targetId === selection.targetId &&
      item.runtimeInstanceId === selection.runtimeInstanceId &&
      item.source === 'sdk' &&
      isPluginChannel(item.channel),
  );
  const schema = event ? pluginPayloadSchema(event.channel) : undefined;
  const parsed = schema?.safeParse(event?.payload);
  const source = parsed?.success ? locationOf(parsed.data) : undefined;
  if (!project || !source)
    throw new Error('The source of this entry is no longer retained for the selected app.');
  return { project, source };
}
