import { expect, it } from 'vitest';
import { createRenderObserver } from '../packages/sdk/src/renders';
import type { RenderEvent } from '../packages/sdk/src/renders';
import { renderHarness, fiber } from './renders-harness';
import { renderEventSchema } from '../packages/protocol/src/diagnostics/renders';
it.each(['16.11.0', '17.0.2', '18.1.0', '18.2.0', '18.3.1', '19.3.0'])(
  'observes committed %s component work without counting reused memo bailout fibers',
  (version) => {
    const test = renderHarness(version),
      observer = createRenderObserver({ enabled: true, target: test.target });
    const events: RenderEvent[] = [];
    observer.subscribe((event) => events.push(event));
    expect(observer.start('baseline').status).toBe('tracking');
    const parent = { ...test.parent, alternate: test.parent };
    parent.child = {
      ...test.child,
      alternate: test.child,
      memoizedProps: { value: 1 },
      sibling: test.memo,
    };
    test.root.current = parent;
    test.hook.onCommitFiberRoot(1, test.root);
    expect(
      events
        .filter((event) => event.kind === 'renders.committed')
        .map((event) => event.displayName),
    ).toEqual(['Parent', 'Child']);
    expect(
      events.find((event) => event.kind === 'renders.committed' && event.displayName === 'Child'),
    ).toMatchObject({
      renderCount: 1,
      mountCount: 0,
      changes: [{ category: 'props', field: 'value', before: { text: '0' }, after: { text: '1' } }],
    });
    expect(test.startProfiling).not.toHaveBeenCalled();
    expect(test.commit).toHaveBeenCalledOnce();
    for (const event of events) expect(renderEventSchema.safeParse(event).success).toBe(true);
    observer.stop();
    expect(test.hook.onCommitFiberRoot).toBe(test.commit);
    observer.dispose();
  },
);
it('separates mounts, preserves class state snapshots and clears baseline state on reset', () => {
  const test = renderHarness(),
    observer = createRenderObserver({ enabled: true, target: test.target });
  const events: RenderEvent[] = [];
  Object.defineProperty(test.target, '__REACT_DEVTOOLS_GLOBAL_HOOK__', { get: () => test.hook });
  observer.subscribe((event) => events.push(event));
  observer.start('first');
  const mounted = fiber('Class', {}, { count: 0 });
  mounted.tag = 1;
  test.root.current = { ...test.parent, alternate: test.parent, child: mounted };
  test.hook.onCommitFiberRoot(1, test.root);
  expect(
    events.find((event) => event.kind === 'renders.committed' && event.displayName === 'Class'),
  ).toMatchObject({ phase: 'mount', mountCount: 1, renderCount: 0 });
  const updated = { ...mounted, alternate: mounted, memoizedState: { count: 1 } };
  test.root.current.child = updated;
  test.hook.onCommitFiberRoot(1, test.root);
  expect(
    events.find(
      (event) =>
        event.kind === 'renders.committed' &&
        event.displayName === 'Class' &&
        event.phase === 'update',
    ),
  ).toMatchObject({
    renderCount: 1,
    changes: [{ category: 'state', field: 'count', before: { text: '0' }, after: { text: '1' } }],
  });
  test.hook.onCommitFiberUnmount(1, updated);
  expect(events.at(-1)).toMatchObject({ kind: 'renders.unmounted' });
  observer.reset('second');
  observer.dispose();
  expect(test.hook.onCommitFiberUnmount).toBe(test.unmount);
});
it.each(['16.11.0', '17.0.2'])(
  'uses possible parent attribution only with complete own visibility and leaves %s contexts unknown',
  (version) => {
    const test = renderHarness(version),
      observer = createRenderObserver({ enabled: true, target: test.target });
    test.child.memoizedProps = {};
    test.child.dependencies = {
      firstContext: { context: { _currentValue: 'default' }, next: null },
    };
    const events: RenderEvent[] = [];
    observer.subscribe((event) => events.push(event));
    observer.start('baseline');
    const parent = {
      ...test.parent,
      alternate: test.parent,
      child: { ...test.child, alternate: test.child },
    };
    test.root.current = parent;
    test.hook.onCommitFiberRoot(1, test.root);
    expect(
      events.find((event) => event.kind === 'renders.committed' && event.displayName === 'Child'),
    ).toMatchObject({ causes: [{ kind: 'unknown' }] });
    observer.dispose();
  },
);
it('rejects unknown renderer generations and never reads disabled target configuration', () => {
  const disabled = createRenderObserver({
    enabled: false,
    get target(): object {
      throw new Error('Disabled target read');
    },
  });
  expect(disabled.start('base').status).toBe('disabled');
  const test = renderHarness('30.0.0'),
    observer = createRenderObserver({ enabled: true, target: test.target });
  expect(observer.start('base').status).toBe('unavailable');
  expect(test.hook.onCommitFiberRoot).toBe(test.commit);
  observer.dispose();
});
