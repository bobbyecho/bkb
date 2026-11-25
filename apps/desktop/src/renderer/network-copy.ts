import type { NetworkBody, NetworkRow } from '@bkb/protocol';

// Full body texts read from the agent; a missing one falls back to the captured preview.
export interface FullBodies {
  request?: string | undefined;
  response?: string | undefined;
}

function bodyText(body: NetworkBody | undefined, full: string | undefined): string | undefined {
  if (full !== undefined) return full;
  if (body?.state !== 'captured' || body.value === undefined) return undefined;
  return typeof body.value === 'string' ? body.value : JSON.stringify(body.value);
}

// A body inside the JSON export: parsed when it is JSON, the text otherwise.
function exportedBody(text: string | undefined): unknown {
  if (text === undefined) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

// The whole exchange with the full bodies where BKB has them (the previews otherwise).
export function requestAsJson(row: NetworkRow, bodies: FullBodies = {}): string {
  const event = row.start ?? row.latest;
  const part = (data: typeof event.request, full: string | undefined) =>
    data ? { headers: data.headers, body: exportedBody(bodyText(data.body, full)) } : null;
  return JSON.stringify(
    {
      method: event.method,
      url: event.url,
      status: row.end?.status ?? null,
      outcome: row.end?.outcome ?? null,
      durationMs: row.end?.durationMs ?? null,
      request: part(event.request, bodies.request),
      response: part(row.end?.response, bodies.response),
    },
    null,
    2,
  );
}

const quote = (value: string): string => `'${value.replace(/'/g, `'\\''`)}'`;

// A curl command for the captured request; curl computes the length itself.
export function requestAsCurl(row: NetworkRow, bodies: FullBodies = {}): string {
  const event = row.start ?? row.latest;
  const parts = ['curl'];
  if (event.method.toUpperCase() !== 'GET') parts.push('-X ' + event.method.toUpperCase());
  parts.push(quote(event.url));
  for (const [name, value] of Object.entries(event.request?.headers ?? {}))
    if (name.toLowerCase() !== 'content-length') parts.push('-H ' + quote(`${name}: ${value}`));
  const body = bodyText(event.request?.body, bodies.request);
  if (body !== undefined) parts.push('--data-raw ' + quote(body));
  return parts.join(' \\\n  ');
}
