import type { ValuePreview } from '../../../protocol/src/value-preview';
import { serializedPreview, withheldPreview } from '../value-preview';
import { read, object } from './access';
interface SavedValue {
  identity: unknown;
  reference: boolean;
  preview: ValuePreview;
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
    const withheld = withheldPreview(key, value);
    if (withheld) return { identity: unavailable, reference: false, preview: withheld };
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
    const preview = serializedPreview(value);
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
