import type { NetworkRow } from '@bkb/protocol';

export type Tone = 'success' | 'info' | 'warning' | 'danger' | 'neutral';

// The usual colours of API tools: reads green, creates orange, changes blue, deletes red.
const METHOD_TONES: Record<string, Tone> = {
  GET: 'success',
  POST: 'warning',
  PUT: 'info',
  PATCH: 'info',
  DELETE: 'danger',
};

export function methodTone(method: string): Tone {
  return METHOD_TONES[method.toUpperCase()] ?? 'neutral';
}

// A response by its class (2xx, 3xx, 4xx, 5xx); a request that failed, timed out or was
// aborted is an error; a pending or partial row has no outcome to colour yet.
export function statusTone(row: NetworkRow): Tone {
  const end = row.end;
  if (!end || !row.start) return 'neutral';
  if (end.outcome !== 'response') return 'danger';
  const status = end.status ?? 0;
  if (status >= 500) return 'danger';
  if (status >= 400) return 'warning';
  if (status >= 300) return 'info';
  return status >= 200 ? 'success' : 'neutral';
}

const OUTCOME_LABELS: Record<string, string> = {
  error: '(failed)',
  timeout: '(timed out)',
  abort: '(canceled)',
  interrupted: '(interrupted)',
};

// The Status column, as Chrome writes it: the number of a response, and a word in parentheses
// for a request with no status. A row whose start is no longer kept says so.
export function statusLabel(row: NetworkRow): string {
  const end = row.end;
  if (!end) return row.status === 'Disconnected' ? '(disconnected)' : '(pending)';
  const label =
    end.outcome === 'response'
      ? end.status === undefined
        ? '(unknown)'
        : String(end.status)
      : (OUTCOME_LABELS[end.outcome] ?? end.outcome);
  return row.start ? label : label + ' (partial)';
}

const OUTCOME_SENTENCES: Record<string, string> = {
  error: 'The request failed before a response arrived.',
  abort: 'The app aborted the request.',
  timeout: 'The request timed out.',
  interrupted: 'The request was interrupted before it finished (the app reloaded or closed).',
};

// One sentence for a request that did not complete, or undefined when it did.
export function outcomeSentence(row: NetworkRow): string | undefined {
  const outcome = row.end?.outcome;
  return outcome === undefined ? undefined : OUTCOME_SENTENCES[outcome];
}

// The sentence and, on its own line, the platform's reason (`Unable to resolve host "…"`) when
// the app reported one.
export function outcomeTooltip(row: NetworkRow): string | undefined {
  const sentence = outcomeSentence(row);
  const reason = row.end?.error;
  if (!sentence) return undefined;
  return reason ? sentence + '\n' + reason : sentence;
}
