import { VALUE_PREVIEW_CHARACTERS } from '../../protocol/src/value-preview';
import type { ValuePreview } from '../../protocol/src/value-preview';
import { isSensitiveKey } from '../../protocol/src/sensitive-key';
import { serialize } from './serialize';

const LIMIT_MARKER = /\[(?:(?:depth|size|property|array) limit|unavailable|unserializable)\]/;

// The previews that are decided from the key and the kind of value alone, before anything is
// serialized: a credential-like key, a scalar that cannot be compared, a very long string.
// Callers that track identity treat these values as not comparable.
export function withheldPreview(key: string, value: unknown): ValuePreview | undefined {
  if (isSensitiveKey(key)) return { status: 'redacted' };
  if (typeof value === 'symbol' || typeof value === 'bigint')
    return { status: 'omitted', reason: 'Unsupported scalar identity' };
  if (typeof value === 'string' && value.length > VALUE_PREVIEW_CHARACTERS)
    return {
      status: 'truncated',
      format: 'javascript-preview',
      text: JSON.stringify(value.slice(0, 64)).slice(0, VALUE_PREVIEW_CHARACTERS),
    };
  return undefined;
}

// A bounded, redacted rendering of a value; `truncated` when the serializer or the character
// budget cut something off.
export function serializedPreview(value: unknown): ValuePreview {
  const text = JSON.stringify(serialize(value));
  return {
    status:
      text.length > VALUE_PREVIEW_CHARACTERS || LIMIT_MARKER.test(text) ? 'truncated' : 'available',
    format: 'javascript-preview',
    text: text.slice(0, VALUE_PREVIEW_CHARACTERS),
  };
}

export function previewValue(key: string, value: unknown): ValuePreview {
  return withheldPreview(key, value) ?? serializedPreview(value);
}
