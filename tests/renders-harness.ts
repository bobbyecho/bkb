import { vi } from 'vitest';
export interface TestFiber {
  tag: number;
  stateNode?: unknown;
  type: { name: string };
  flags: number;
  effectTag: number;
  memoizedProps: Record<string, unknown>;
  memoizedState: unknown;
  alternate?: TestFiber | undefined;
  child?: TestFiber | undefined;
  sibling?: TestFiber | undefined;
  dependencies?: unknown;
}
export function fiber(
  name: string,
  props: Record<string, unknown> = {},
  memoizedState: unknown = null,
): TestFiber {
  return { tag: 0, type: { name }, flags: 1, effectTag: 1, memoizedProps: props, memoizedState };
}
export function renderHarness(version = '18.1.0') {
  const parent = fiber('Parent');
  const child = fiber('Child', { value: 0 });
  const memo = fiber('Memo');
  memo.tag = 15;
  parent.child = child;
  child.sibling = memo;
  const root = { current: parent };
  const commit = vi.fn(),
    unmount = vi.fn(),
    startProfiling = vi.fn(() => {
      throw new Error('Profiling must never start');
    });
  const hook = {
    renderers: new Map([[1, { version, startProfiling }]]),
    getFiberRoots: () => new Set([root]),
    onCommitFiberRoot: commit,
    onCommitFiberUnmount: unmount,
  };
  return {
    parent,
    child,
    memo,
    root,
    hook,
    commit,
    unmount,
    startProfiling,
    target: { __REACT_DEVTOOLS_GLOBAL_HOOK__: hook },
  };
}
