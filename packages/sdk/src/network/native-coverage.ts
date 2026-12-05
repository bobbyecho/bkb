import { property } from './property';
import type { NetworkCoverage } from './reporter';

type Entry = NetworkCoverage['apis'][number];

// What `BKBNetwork.getCoverage()` resolves (docs/NETWORK.md, "Coverage"): one record per image
// library that is on the class path, the OkHttp hook state and the native queue's drop count.
// The bridge crosses a process boundary, so every field is checked here.
const NAMES: Record<string, string> = {
  fresco: 'Fresco',
  glide: 'Glide',
  coil: 'Coil',
  picasso: 'Picasso',
};
const MAX_ENTRIES = 16;
const MAX_REASON = 300;
const MAX_VERSION = 24;

function text(value: unknown, limit: number): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value.slice(0, limit) : undefined;
}

// hooked -> available, not-hooked -> unavailable, degraded or anything else -> unverified.
function statusOf(state: unknown): Entry['status'] {
  if (state === 'hooked') return 'available';
  return state === 'not-hooked' ? 'unavailable' : 'unverified';
}

function libraryEntry(record: unknown): Entry | undefined {
  const id = String(property(record, 'id'));
  const name = Object.prototype.hasOwnProperty.call(NAMES, id) ? NAMES[id] : undefined;
  if (!name) return undefined;
  const version = text(property(record, 'version'), MAX_VERSION);
  const state = property(record, 'state');
  const reason = text(property(record, 'reason'), MAX_REASON);
  return {
    api: version ? `${name} ${version}` : name,
    status: statusOf(state),
    reason: reason ?? (state === 'hooked' ? 'Hooked.' : 'Not reported by the app.'),
  };
}

function droppedEntry(dropped: unknown): Entry | undefined {
  if (typeof dropped !== 'number' || !Number.isFinite(dropped) || dropped < 1) return undefined;
  return {
    api: 'Native event queue',
    status: 'unverified',
    reason: `${Math.floor(dropped)} native events were dropped before they reached JavaScript (queue full or no listener). The request list has gaps.`,
  };
}

// The base entries (the first one describes the OkHttp interceptor) plus what the app reported:
// one entry per library, the drop count, and a note on the first entry when the build-time hook
// is on every OkHttp client. At most 16 entries; an invalid report adds nothing.
export function withNativeReport(base: Entry[], report: unknown): Entry[] {
  const libraries = property(report, 'libraries');
  const added: Entry[] = [];
  for (const record of Array.isArray(libraries) ? libraries : []) {
    const entry = libraryEntry(record);
    if (entry) added.push(entry);
  }
  const dropped = droppedEntry(property(report, 'dropped'));
  if (dropped) added.push(dropped);
  const first = base[0];
  const hooked = first && property(report, 'okhttpHooked') === true;
  const okhttp = text(property(report, 'okhttp'), MAX_VERSION);
  const hookNote = ` Also on every other OkHttp client (build-time hook${okhttp ? `, OkHttp ${okhttp}` : ''}).`;
  const head = hooked ? [{ ...first, reason: first.reason + hookNote }, ...base.slice(1)] : base;
  return [...head, ...added].slice(0, MAX_ENTRIES);
}

// The JavaScript and native entries as one list: the same api name appears once (first wins),
// and the list stays within the schema's 16 entries.
export function mergeCoverage(
  javascript: NetworkCoverage,
  native: NetworkCoverage['apis'],
): NetworkCoverage {
  const seen = new Set<string>();
  const apis: Entry[] = [];
  for (const entry of [...javascript.apis, ...native]) {
    if (seen.has(entry.api) || apis.length >= MAX_ENTRIES) continue;
    seen.add(entry.api);
    apis.push(entry);
  }
  return { ...javascript, apis };
}
