import type { NetworkBody, NetworkRow } from '@bkb/protocol';

// The captured body as JSON text, or undefined when it is not JSON (plain text, a form, an
// omitted body). A string preview counts when it parses to an object or an array.
export function bodyJson(body: NetworkBody | undefined): string | undefined {
  if (body?.state !== 'captured' || body.value === undefined) return undefined;
  if (typeof body.value !== 'string') return JSON.stringify(body.value, null, 2);
  try {
    const parsed: unknown = JSON.parse(body.value);
    return parsed !== null && typeof parsed === 'object'
      ? JSON.stringify(parsed, null, 2)
      : undefined;
  } catch {
    return undefined;
  }
}

function bodyText(body: NetworkBody | undefined): string | undefined {
  if (body?.state !== 'captured' || body.value === undefined) return undefined;
  return typeof body.value === 'string' ? body.value : JSON.stringify(body.value);
}

// The whole exchange as BKB captured it (bodies are bounded previews).
export function requestAsJson(row: NetworkRow): string {
  const event = row.start ?? row.latest;
  const part = (data: typeof event.request) =>
    data ? { headers: data.headers, body: data.body.value ?? null } : null;
  return JSON.stringify(
    {
      method: event.method,
      url: event.url,
      status: row.end?.status ?? null,
      outcome: row.end?.outcome ?? null,
      durationMs: row.end?.durationMs ?? null,
      request: part(event.request),
      response: part(row.end?.response),
    },
    null,
    2,
  );
}

const quote = (value: string): string => `'${value.replace(/'/g, `'\\''`)}'`;

// A curl command for the captured request; curl computes the length itself.
export function requestAsCurl(row: NetworkRow): string {
  const event = row.start ?? row.latest;
  const parts = ['curl'];
  if (event.method.toUpperCase() !== 'GET') parts.push('-X ' + event.method.toUpperCase());
  parts.push(quote(event.url));
  for (const [name, value] of Object.entries(event.request?.headers ?? {}))
    if (name.toLowerCase() !== 'content-length') parts.push('-H ' + quote(`${name}: ${value}`));
  const body = bodyText(event.request?.body);
  if (body !== undefined) parts.push('--data-raw ' + quote(body));
  return parts.join(' \\\n  ');
}
