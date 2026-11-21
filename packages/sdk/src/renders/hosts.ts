import { read, object } from './access';
import { component, displayName } from './backend';
import type { RenderHostTarget } from '../../../protocol/src/renders-provider';
export const instrumentationNames = [
  'BKBRenderOverlay',
  'BKBRenderOverlayHost',
  'BKBRenderDiagnostics',
];
export function nativeTag(fiber: unknown): number | undefined {
  const node = read(fiber, 'stateNode');
  const tag = read(read(node, 'canonical'), 'nativeTag') ?? read(node, '_nativeTag');
  return typeof tag === 'number' && Number.isInteger(tag) && tag > 0 ? tag : undefined;
}
export function hostTargets(root: object): RenderHostTarget[] {
  if (hiddenAncestor(root)) return [];
  const result: RenderHostTarget[] = [];
  const stack: unknown[] = [root],
    seen = new Set<object>();
  while (stack.length && seen.size < 128 && result.length < 4) {
    const fiber = stack.pop();
    if (!object(fiber) || seen.has(fiber)) continue;
    seen.add(fiber);
    if (component(fiber) && instrumentationNames.indexOf(displayName(fiber)) >= 0) continue;
    if (read(fiber, 'tag') === 22 && read(fiber, 'memoizedState')) continue;
    if (read(fiber, 'tag') === 5) {
      const tag = nativeTag(fiber);
      if (tag !== undefined) result.push({ tag, clips: clipAncestors(fiber) });
      continue;
    }
    let child = read(fiber, 'child');
    const siblings = new Set<object>();
    while (object(child) && !siblings.has(child) && siblings.size < 64) {
      siblings.add(child);
      stack.push(child);
      child = read(child, 'sibling');
    }
  }
  return result;
}
function hiddenAncestor(fiber: object): boolean {
  const seen = new Set<object>();
  let parent: unknown = fiber;
  while (object(parent) && !seen.has(parent) && seen.size < 64) {
    seen.add(parent);
    if (read(parent, 'tag') === 22 && read(parent, 'memoizedState')) return true;
    parent = read(parent, 'return');
  }
  return false;
}
function clipAncestors(fiber: object): number[] {
  const result: number[] = [],
    seen = new Set<object>();
  let parent = read(fiber, 'return');
  while (object(parent) && !seen.has(parent) && seen.size < 64 && result.length < 4) {
    seen.add(parent);
    if (read(parent, 'tag') === 5 && clips(parent)) {
      const tag = nativeTag(parent);
      if (tag !== undefined) result.push(tag);
    }
    parent = read(parent, 'return');
  }
  return result;
}
function clips(fiber: object): boolean {
  const node = read(fiber, 'stateNode');
  const config = read(read(node, 'canonical'), 'viewConfig') ?? read(node, 'viewConfig');
  const name = read(config, 'uiViewClassName');
  const style = read(read(fiber, 'memoizedProps'), 'style');
  const styles = Array.isArray(style) ? style.slice(0, 16) : [style];
  return (
    (typeof name === 'string' && /ScrollView|ScrollContent/i.test(name)) ||
    styles.some(
      (value) => read(value, 'overflow') === 'hidden' || read(value, 'overflow') === 'scroll',
    )
  );
}
