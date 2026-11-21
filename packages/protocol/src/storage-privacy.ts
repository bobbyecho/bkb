import type { StoragePreview } from './storage-provider';
import { STORAGE_PREVIEW_CHARACTERS } from './storage-provider';

export function sensitiveStorageKey(key: string): boolean {
  return /authorization|cookie|password|passwd|secret|token|api[-_]?key|credential/i.test(key);
}
export function storagePreview(key: string, value: string): StoragePreview {
  if (sensitiveStorageKey(key))
    return { text: '[redacted]', format: 'text', redacted: true, truncated: false };
  if (value.length > 65536)
    return {
      text: '[value exceeds safe preview limit]',
      format: 'text',
      redacted: false,
      truncated: true,
    };
  let redacted = false;
  let text = value;
  let format: StoragePreview['format'] = 'text';
  try {
    const parsed: unknown = JSON.parse(value);
    text = JSON.stringify(parsed, (name, item: unknown): unknown => {
      if (sensitiveStorageKey(name)) {
        redacted = true;
        return '[redacted]';
      }
      if (typeof item === 'string' && credentialText(item)) {
        redacted = true;
        return '[redacted]';
      }
      return item;
    });
    if (!redacted) text = value;
    format = 'json';
  } catch {
    if (/^\s*[{[]/.test(value))
      return {
        text: '[unavailable JSON preview]',
        format: 'text',
        redacted: true,
        truncated: true,
      };
    if (credentialText(value)) {
      text = '[redacted]';
      redacted = true;
    }
  }
  return {
    text: text.slice(0, STORAGE_PREVIEW_CHARACTERS),
    format,
    redacted,
    truncated: text.length > STORAGE_PREVIEW_CHARACTERS,
  };
}
function credentialText(text: string): boolean {
  return /\bBearer\s+\S+|\beyJ[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+\.|(?:password|token|secret|api[-_]?key)\s*[=:]/i.test(
    text,
  );
}
