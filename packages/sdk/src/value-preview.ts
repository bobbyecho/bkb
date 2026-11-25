import { VALUE_PREVIEW_CHARACTERS } from '../../protocol/src/value-preview';
import type { ValuePreview } from '../../protocol/src/value-preview';
import { serialize } from './serialize';
import type { JsonValue } from './types';

const LIMIT_MARKER = /\[(?:(?:depth|size|property|array) limit|unavailable|unserializable)\]/;

// The previews decided from the kind of value alone, before anything is serialized: a scalar
// that cannot be compared, a very long string. Callers that track identity treat these values as
// not comparable. Nothing is withheld for its name: this is development data.
export function scalarPreview(value: unknown): ValuePreview | undefined {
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

// A bounded rendering of a value; `truncated` when the serializer or the character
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

const SNAPSHOT_CHARACTERS = 12000;

// A bounded copy of a value for the desktop to browse as a tree. `truncated` is true
// when the serializer left parts out or the text had to be cut; a value too long for one frame
// is returned as the start of its JSON text.
export function snapshotValue(value: unknown): { data: JsonValue; truncated: boolean } {
  const data = serialize(value);
  const text = JSON.stringify(data);
  if (text.length > SNAPSHOT_CHARACTERS) return { data: text.slice(0, 4000), truncated: true };
  const cutByLimit =
    typeof data === 'object' && data !== null && !Array.isArray(data) && data.truncated === true;
  return { data, truncated: cutByLimit || LIMIT_MARKER.test(text) };
}

export function previewValue(value: unknown): ValuePreview {
  return scalarPreview(value) ?? serializedPreview(value);
}
