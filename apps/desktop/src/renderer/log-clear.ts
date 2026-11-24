import type { LogEvent } from '@bkb/protocol';
import { logEventKey } from './EventList';

// Clear empties the view, not the agent's history. The events hidden by the last Clear are
// remembered per Console/Native Logs scope for the rest of the session, so switching to
// another project and back keeps them hidden while new events still appear.
const hidden = new Map<string, Set<string>>();

export function hiddenLogKeys(scope: string): Set<string> {
  return hidden.get(scope) ?? new Set();
}

export function clearLogView(scope: string, events: LogEvent[]): void {
  hidden.set(scope, new Set(events.map(logEventKey)));
}
