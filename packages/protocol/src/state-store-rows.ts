import { storeUpdateSchema } from './diagnostics/state-stores';
import type { StoreUpdatePayload } from './diagnostics/state-stores';
import { STATE_STORES_CHANNEL } from './plugin-channels';
import type { LogEvent, Target } from './models';

const MAX_ROWS = 500;
const MAX_SUMMARY_CHANGES = 3;
const MAX_SUMMARY_VALUE = 24;

type Preview = StoreUpdatePayload['changes'][number]['before'];

export interface StoreUpdateRow {
  // The event id of the latest update in the row.
  id: string;
  timestamp: number;
  update: StoreUpdatePayload;
  // How many identical updates in a row this row stands for (same store, action and paths).
  count: number;
}

function previewText(preview: Preview): string {
  if (preview === null) return '';
  if (preview.status === 'available' || preview.status === 'truncated') {
    return preview.text.length > MAX_SUMMARY_VALUE
      ? preview.text.slice(0, MAX_SUMMARY_VALUE - 1) + '…'
      : preview.text;
  }
  return preview.status === 'redacted' ? '(withheld)' : '(unavailable)';
}

// The change in one line, the way a developer would say it: `count 0 → 1`, `items[2] added`.
export function changeSummary(update: StoreUpdatePayload): string {
  const parts = update.changes.slice(0, MAX_SUMMARY_CHANGES).map((change) => {
    const path = change.path || 'state';
    if (change.kind === 'added') return path + ' added';
    if (change.kind === 'removed') return path + ' removed';
    return path + ' ' + previewText(change.before) + ' → ' + previewText(change.after);
  });
  const more = update.changes.length - MAX_SUMMARY_CHANGES + update.omittedChanges;
  if (more > 0) parts.push('+' + more + ' more');
  return parts.join(', ');
}

function signature(update: StoreUpdatePayload): string {
  return [update.storeId, update.action, ...update.changes.map((change) => change.path)].join('\0');
}

// The store updates of one runtime in the order they happened, with identical updates in a row
// folded into one counted row. Payloads that are not valid store updates are skipped.
export function stateStoreRows(events: LogEvent[], target: Target): StoreUpdateRow[] {
  const rows: StoreUpdateRow[] = [];
  let lastSignature = '';
  for (const event of events) {
    if (
      event.source !== 'sdk' ||
      event.channel !== STATE_STORES_CHANNEL ||
      event.workspaceId !== target.workspaceId ||
      event.targetId !== target.id ||
      event.runtimeInstanceId !== target.runtimeInstanceId
    )
      continue;
    const parsed = storeUpdateSchema.safeParse(event.payload);
    if (!parsed.success) continue;
    const update = parsed.data;
    const current = signature(update);
    const previous = rows[rows.length - 1];
    if (previous && current === lastSignature) {
      previous.count += 1;
      previous.id = event.eventId;
      previous.timestamp = event.timestamp;
      previous.update = update;
    } else rows.push({ id: event.eventId, timestamp: event.timestamp, update, count: 1 });
    lastSignature = current;
  }
  return rows.slice(-MAX_ROWS);
}
