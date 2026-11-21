import { redactImageUri } from '../../../protocol/src/image-source';
import { createId } from '../types';
import type { ImagePreview } from '../../../protocol/src/image-provider';

export function imageSourcePreview(source: unknown): ImagePreview {
  try {
    return readSourcePreview(source);
  } catch {
    return { status: 'unavailable', reason: 'Image source descriptor is unavailable' };
  }
}
function readSourcePreview(source: unknown): ImagePreview {
  if (typeof source === 'number')
    return { status: 'available', format: 'text', text: 'Bundled asset #' + source };
  if (Array.isArray(source))
    return {
      status: 'available',
      format: 'text',
      text: 'Source candidates (' + source.length + ')',
    };
  const descriptor =
    source && typeof source === 'object'
      ? Object.getOwnPropertyDescriptor(source, 'uri')
      : undefined;
  const uri: unknown = typeof source === 'string' ? source : descriptor && descriptor.value;
  if (typeof uri !== 'string') return { status: 'unavailable', reason: 'No public source URI' };
  if (/^data:/i.test(uri)) return { status: 'redacted' };
  if (/^(?:file|content|ph):/i.test(uri))
    return { status: 'available', format: 'text', text: 'Local device image' };
  return {
    status: 'available',
    format: 'text',
    text: redactImageUri(uri),
  };
}

export function imageSourceKey(source: unknown): string {
  try {
    return sourceKey(source, 0, { remaining: 128 });
  } catch {
    return 'opaque:' + createId();
  }
}
function sourceKey(source: unknown, depth: number, budget: { remaining: number }): string {
  if (--budget.remaining < 0) return 'opaque:' + createId();
  if (depth > 4) return 'opaque:' + createId();
  if (source === null || typeof source !== 'object') {
    const text = String(source);
    return text.length <= 4096
      ? typeof source + ':' + JSON.stringify(text)
      : 'opaque:' + createId();
  }
  const keys = Object.keys(source).sort();
  if (keys.length > 32) return 'opaque:' + createId();
  return JSON.stringify(
    keys.map((key) => {
      const descriptor = Object.getOwnPropertyDescriptor(source, key);
      return [
        key,
        descriptor && 'value' in descriptor
          ? sourceKey(descriptor.value, depth + 1, budget)
          : '[accessor]',
      ];
    }),
  );
}
