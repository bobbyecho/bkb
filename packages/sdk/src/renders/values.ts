import type { RenderPreview } from '../../../protocol/src/renders-provider';
import { serialize } from '../serialize';
import { isSensitiveKey } from '../../../protocol/src/sensitive-key';
import { read, object } from './access';
interface SavedValue {
  identity: unknown;
  reference: boolean;
  preview: RenderPreview;
}
const unavailable = Symbol('unobserved');
export class RenderValues {
  private readonly identities = new WeakMap<object, number>();
  private next = 0;
  save(container: unknown, key: string): SavedValue {
    let descriptor: PropertyDescriptor | undefined;
    try {
      if (object(container)) descriptor = Object.getOwnPropertyDescriptor(container, key);
    } catch {
      /* Proxies may reject metadata access. */
    }
    if (!descriptor || !('value' in descriptor))
      return {
        identity: unavailable,
        reference: false,
        preview: { status: 'unavailable', reason: 'Accessor or missing field' },
      };
    const value: unknown = descriptor.value;
    if (isSensitiveKey(key))
      return { identity: unavailable, reference: false, preview: { status: 'redacted' } };
    if (typeof value === 'symbol' || typeof value === 'bigint')
      return {
        identity: unavailable,
        reference: false,
        preview: { status: 'omitted', reason: 'Unsupported scalar identity' },
      };
    if (typeof value === 'string' && value.length > 256)
      return {
        identity: unavailable,
        reference: false,
        preview: {
          status: 'truncated',
          format: 'javascript-preview',
          text: JSON.stringify(value.slice(0, 64)).slice(0, 256),
        },
      };
    const reference = object(value);
    let identity: unknown = value;
    if (reference) {
      let id = this.identities.get(value);
      if (id === undefined) {
        id = ++this.next;
        this.identities.set(value, id);
      }
      identity = id;
    }
    const text = JSON.stringify(serialize(value));
    const preview: RenderPreview = {
      status:
        text.length > 256 ||
        /\[(?:(?:depth|size|property|array) limit|unavailable|unserializable)\]/.test(text)
          ? 'truncated'
          : 'available',
      format: 'javascript-preview',
      text: text.slice(0, 256),
    };
    return { identity, reference, preview };
  }
}
export function sameValue(before: SavedValue, after: SavedValue): boolean {
  return before.reference === after.reference && Object.is(before.identity, after.identity);
}
export function referenceOnly(before: SavedValue, after: SavedValue): boolean {
  return (
    before.reference &&
    after.reference &&
    read(before.preview, 'text') === read(after.preview, 'text') &&
    before.preview.status === 'available' &&
    after.preview.status === 'available'
  );
}
export type { SavedValue };
