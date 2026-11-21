import { renderEventSchema } from './diagnostics/renders';
import type { z } from 'zod';
import type { LogEvent, Target } from './models';
export const RENDERS_CHANNEL = 'bkb.renders';
export type RenderCommit = Extract<
  z.infer<typeof renderEventSchema>,
  { kind: 'renders.committed' }
>;
export interface RenderHistoryEntry {
  eventId: string;
  timestamp: number;
  commit: RenderCommit;
}
export interface RenderRow {
  id: string;
  latest: RenderCommit;
  unmounted: boolean;
  history: RenderHistoryEntry[];
  sourceEventId?: string;
  source?: NonNullable<RenderCommit['source']>;
}
export function renderRows(
  events: LogEvent[],
  target: Target,
  baselineId: string | null,
): RenderRow[] {
  const rows = new Map<string, RenderRow>();
  for (const event of events) {
    if (
      event.source !== 'sdk' ||
      event.channel !== RENDERS_CHANNEL ||
      event.workspaceId !== target.workspaceId ||
      event.targetId !== target.id ||
      event.runtimeInstanceId !== target.runtimeInstanceId
    )
      continue;
    const parsed = renderEventSchema.safeParse(event.payload);
    if (!parsed.success || parsed.data.baselineId !== baselineId) continue;
    const commit = parsed.data,
      existing = rows.get(commit.instanceId);
    if (commit.kind === 'renders.unmounted') {
      if (existing) existing.unmounted = true;
      continue;
    }
    const row = existing ?? {
      id: commit.instanceId,
      latest: commit,
      unmounted: false,
      history: [],
    };
    if (commit.renderCount < row.latest.renderCount) continue;
    row.latest = commit;
    row.history.push({ eventId: event.eventId, timestamp: event.timestamp, commit });
    row.history = row.history.slice(-20);
    if (commit.source) {
      row.sourceEventId = event.eventId;
      row.source = commit.source;
    }
    rows.set(row.id, row);
    if (rows.size > 512) {
      const oldest = rows.keys().next().value;
      if (oldest) rows.delete(oldest);
    }
  }
  return [...rows.values()].sort(
    (a, b) =>
      b.latest.renderCount - a.latest.renderCount ||
      a.latest.displayName.localeCompare(b.latest.displayName) ||
      a.id.localeCompare(b.id),
  );
}
export function renderCauseLabel(commit: RenderCommit): string {
  return commit.causes
    .map((cause) =>
      cause.kind === 'unknown'
        ? 'Unknown'
        : cause.kind === 'parent'
          ? 'Parent (possible)'
          : cause.kind + ' (observed)',
    )
    .join(', ');
}
