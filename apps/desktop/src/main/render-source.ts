import { renderEventSchema } from '@bkb/protocol/diagnostics';
import { RENDERS_CHANNEL } from '@bkb/protocol';
import type { AgentSnapshot, RenderSourceSelection, Project } from '@bkb/protocol';
import type { SourceLocation } from './source-editor';
export function resolveRenderSource(
  snapshot: AgentSnapshot,
  selection: RenderSourceSelection,
): { project: Project; source: SourceLocation } {
  const project = snapshot.projects.find(
    (project) => project.workspaceId === selection.workspaceId,
  );
  const target = snapshot.targets.find(
    (target) =>
      target.workspaceId === selection.workspaceId &&
      target.id === selection.targetId &&
      target.runtimeInstanceId === selection.runtimeInstanceId,
  );
  const session = snapshot.renders?.find(
    (session) =>
      session.workspaceId === selection.workspaceId &&
      session.targetId === target?.id &&
      session.runtimeInstanceId === target.runtimeInstanceId &&
      session.baselineId === selection.baselineId,
  );
  const event = snapshot.events.find(
    (event) =>
      event.eventId === selection.eventId &&
      event.workspaceId === selection.workspaceId &&
      event.targetId === target?.id &&
      event.runtimeInstanceId === target.runtimeInstanceId &&
      event.source === 'sdk' &&
      event.channel === RENDERS_CHANNEL,
  );
  const parsed = renderEventSchema.safeParse(event?.payload);
  if (
    !project ||
    !session ||
    !parsed.success ||
    parsed.data.kind !== 'renders.committed' ||
    parsed.data.instanceId !== selection.instanceId ||
    parsed.data.baselineId !== selection.baselineId ||
    !parsed.data.source
  )
    throw new Error(
      'This component source is no longer retained in the selected runtime and baseline.',
    );
  const { file, line, column } = parsed.data.source;
  return { project, source: { file, line, column } };
}
