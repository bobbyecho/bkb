import { AnyMap, decodedMappings } from '@jridgewell/trace-mapping';
import type { TraceMap } from '@jridgewell/trace-mapping';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { relative, resolve } from 'node:path';
import { z } from 'zod';
import type { AssetRow } from '@bkb/protocol/assets-workbench';
import { sha256 } from './files';

const flatMapSchema = z.object({
  version: z.literal(3),
  file: z.string().optional(),
  sources: z.array(z.string().max(4096)).max(50000),
  names: z.array(z.string()).max(1000000),
  mappings: z.string().max(64 * 1024 * 1024),
  sourceRoot: z.string().optional(),
  sourcesContent: z.array(z.string().nullable()).max(50000).optional(),
});
const sectionSchema = z.object({
  version: z.literal(3),
  sections: z
    .array(
      z
        .object({
          offset: z.object({
            line: z.number().int().nonnegative(),
            column: z.number().int().nonnegative(),
          }),
          map: z.unknown(),
        })
        .strict(),
    )
    .max(4096),
});
function validateMap(value: unknown, depth = 0, budget = { nodes: 0, sources: 0 }): void {
  if (++budget.nodes > 4096) throw new Error('Source-map section count exceeds the limit.');
  if (depth > 8) throw new Error('Source-map section nesting exceeds the limit.');
  const sections = sectionSchema.safeParse(value);
  if (sections.success) {
    for (const section of sections.data.sections) validateMap(section.map, depth + 1, budget);
  } else {
    budget.sources += flatMapSchema.parse(value).sources.length;
    if (budget.sources > 50000) throw new Error('Source-map source count exceeds the limit.');
  }
}
export function packageForSource(file: string): string {
  const normalized = '/' + file.replaceAll('\\', '/');
  const position = normalized.lastIndexOf('/node_modules/');
  if (position < 0) return 'Application / other sources';
  const parts = normalized.slice(position + 14).split('/');
  return parts[0]?.startsWith('@') ? parts.slice(0, 2).join('/') : (parts[0] ?? 'Unknown package');
}
function sourceRow(
  map: TraceMap,
  index: number,
  root: string,
  line: number,
  column: number,
): AssetRow {
  const resolved = map.resolvedSources[index];
  if (!resolved) throw new Error('Source map references an unknown source.');
  const file = resolved.startsWith('file:') ? fileURLToPath(resolved) : resolved;
  const name = file.startsWith('/') ? relative(root, file) : file;
  const content = map.sourcesContent?.[index];
  return {
    id: sha256('module:' + name),
    category: 'module',
    name,
    bytes: 0,
    packageName: packageForSource(name),
    source: {
      file,
      line: line + 1,
      column: column + 1,
      ...(typeof content === 'string' ? { sha256: sha256(content) } : {}),
    },
  };
}
export function attributeBundle(
  bundle: string,
  mapText: string,
  mapFile: string,
  root: string,
): AssetRow[] {
  const raw: unknown = JSON.parse(mapText);
  validateMap(raw);
  const map = AnyMap(mapText, pathToFileURL(resolve(mapFile)).href);
  const lines = bundle.split('\n');
  const decoded = decodedMappings(map);
  const rows = new Map<string, AssetRow>();
  const sources = new Map<number, AssetRow>();
  let segmentCount = 0;
  for (const [lineIndex, segments] of decoded.entries()) {
    segmentCount += segments.length;
    if (segmentCount > 4000000) throw new Error('Source-map segment budget exceeded.');
    const line = lines[lineIndex];
    if (line === undefined && segments.length)
      throw new Error('Source map extends past the bundle.');
    if (line === undefined) continue;
    for (const [index, segment] of segments.entries()) {
      if (segment.some((value) => !Number.isSafeInteger(value) || value < 0))
        throw new Error('Source map contains an invalid index.');
      const start = segment[0];
      const end = segments[index + 1]?.[0] ?? line.length;
      validateColumns(line, start, end);
      if (segment.length === 1 || start === end) continue;
      let row = sources.get(segment[1]);
      if (!row) {
        row = sourceRow(map, segment[1], root, segment[2], segment[3]);
        sources.set(segment[1], row);
      }
      const previous = rows.get(row.id) ?? row;
      previous.bytes += Buffer.byteLength(line.slice(start, end));
      rows.set(row.id, previous);
      if (rows.size > 50000) throw new Error('Source count exceeds the analysis limit.');
    }
  }
  return [...rows.values()];
}
function validateColumns(line: string, start: number, end: number): void {
  if (start < 0 || end < start || end > line.length)
    throw new Error('Source-map columns do not fit the bundle.');
  for (const column of [start, end]) {
    const previous = line.charCodeAt(column - 1);
    const current = line.charCodeAt(column);
    if (previous >= 0xd800 && previous <= 0xdbff && current >= 0xdc00 && current <= 0xdfff)
      throw new Error('Source-map boundary splits a Unicode character.');
  }
}
