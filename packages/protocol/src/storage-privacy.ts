import type { StoragePreview } from './storage-provider';
import { STORAGE_PREVIEW_CHARACTERS } from './storage-provider';

// A stored value as the desktop shows it: the text itself (nothing is redacted; this is
// development data), marked as JSON when it parses, and cut to the preview size.
export function storagePreview(value: string): StoragePreview {
  if (value.length > 65536)
    return { text: '[value exceeds safe preview limit]', format: 'text', truncated: true };
  let format: StoragePreview['format'] = 'text';
  try {
    JSON.parse(value);
    format = 'json';
  } catch {
    // Plain text stays text.
  }
  return {
    text: value.slice(0, STORAGE_PREVIEW_CHARACTERS),
    format,
    truncated: value.length > STORAGE_PREVIEW_CHARACTERS,
  };
}
