// What plugin packages need from the core: describing a value the way BKB shows it (bounded text,
// credential-like keys withheld) and holding their events until BKB listens. The plugins import
// this, never a copy.
export { previewValue, snapshotValue } from './value-preview';
export { createEventHub } from './event-hub';
export type { EventHub } from './event-hub';
export { isSensitiveKey } from '../../protocol/src/sensitive-key';
export type { ValuePreview } from '../../protocol/src/value-preview';

// Where the wrapped call is, or null when the Babel plugin gave no location.
export function trackSource(
  meta: TrackMeta | undefined,
): { file: string; line: number; column: number } | null {
  if (!meta || meta.file === null || meta.line === null) return null;
  return { file: meta.file, line: meta.line, column: meta.column ?? 1 };
}

// What the Babel plugin knows about the call it wrapped, handed to the plugin's tracker as its
// second argument.
export interface TrackMeta {
  variable: string | null;
  file: string | null;
  line: number | null;
  column: number | null;
}
