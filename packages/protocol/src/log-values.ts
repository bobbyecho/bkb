// A console call's arguments reach the desktop as an array. An argument longer than
// LOG_VALUE_PREVIEW_BYTES is replaced there by this preview, and its full text goes to the agent
// once (the `network-body` frames with kind `log`, see network-bodies.ts), kept under `bodyId`.
export const LOG_VALUE_MARKER = '__bkbValue';
export const LOG_VALUE_PREVIEW_BYTES = 4096;
// Larger values are not loaded into the detail by themselves; Copy logs still copies them whole.
export const LOG_VALUE_LOAD_BYTES = 1024 * 1024;

export interface LogValuePreview {
  [LOG_VALUE_MARKER]: 'string' | 'json';
  // The start of the value's text.
  preview: string;
  // UTF-8 bytes of the full text.
  size: number;
  bodyId: string;
}

export function isLogValuePreview(value: unknown): value is LogValuePreview {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const kind: unknown = Reflect.get(value, LOG_VALUE_MARKER);
  return (
    (kind === 'string' || kind === 'json') &&
    typeof Reflect.get(value, 'preview') === 'string' &&
    typeof Reflect.get(value, 'size') === 'number' &&
    typeof Reflect.get(value, 'bodyId') === 'string'
  );
}
