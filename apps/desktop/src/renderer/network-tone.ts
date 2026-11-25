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
