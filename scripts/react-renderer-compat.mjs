import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { rendererScenario } from './probes/react-renderer-scenario.mjs';
const versions = ['16.11.0', '17.0.2', '18.3.1'];
const root = resolve('.bkb-local/react-renderer-compat');
if (process.argv.includes('--prepare')) await prepare();
const require = createRequire(import.meta.url);
const { createRenderObserver } = require('../packages/sdk/dist/renders.cjs');
const results = [];
for (const version of versions) results.push(await verifyRenderer(version));
const evidence = resolve('.bkb-local/evidence/react-renderer-compat');
await mkdir(evidence, { recursive: true });
const sdk = createHash('sha256')
  .update(await readFile('packages/sdk/dist/renders.cjs'))
  .digest('hex');
await writeFile(
  evidence + '/result.json',
  JSON.stringify(
    {
      passed: true,
      sdk,
      versions: results,
      mobileFixturesAdded: 0,
      scope: 'Actual React test-renderer reconcilers in Node, not native RN minor verification.',
    },
    null,
    2,
  ) + '\n',
);
console.log('React renderer compatibility passed: ' + versions.join(', '));
async function prepare() {
  for (const version of versions) {
    const directory = root + '/' + version;
    await mkdir(directory, { recursive: true });
    await writeFile(
      directory + '/package.json',
      JSON.stringify(
        {
          name: 'bkb-react-reconciler-check',
          private: true,
          dependencies: { react: version, 'react-test-renderer': version },
        },
        null,
        2,
      ) + '\n',
    );
    execFileSync(
      'npm',
      [
        'install',
        '--ignore-scripts',
        '--no-audit',
        '--no-fund',
        '--prefer-offline',
        '--registry=https://registry.npmjs.org',
      ],
      { cwd: directory, stdio: 'pipe' },
    );
  }
}
function developmentHook() {
  const renderers = new Map(),
    roots = new Map();
  let next = 0;
  return {
    supportsFiber: true,
    renderers,
    inject(renderer) {
      const id = ++next;
      renderers.set(id, renderer);
      return id;
    },
    getFiberRoots(id) {
      if (!roots.has(id)) roots.set(id, new Set());
      return roots.get(id);
    },
    onCommitFiberRoot(id, root) {
      const set = this.getFiberRoots(id);
      if (root.current.memoizedState?.element) set.add(root);
      else set.delete(root);
    },
    onCommitFiberUnmount() {},
  };
}
async function verifyRenderer(version) {
  const original = Object.getOwnPropertyDescriptor(globalThis, '__REACT_DEVTOOLS_GLOBAL_HOOK__');
  const hook = developmentHook();
  Object.defineProperty(globalThis, '__REACT_DEVTOOLS_GLOBAL_HOOK__', {
    configurable: true,
    get: () => hook,
  });
  let observer, tree;
  try {
    const load = createRequire(root + '/' + version + '/package.json');
    const React = load('react'),
      Renderer = load('react-test-renderer');
    assert.equal(React.version, version);
    const scenario = rendererScenario(React),
      events = [];
    await Renderer.act(async () => {
      tree = Renderer.create(
        React.createElement(React.StrictMode, null, React.createElement(scenario.Parent)),
      );
    });
    observer = createRenderObserver({
      enabled: true,
      target: globalThis,
      includeNames: [
        'Parent',
        'PropLeaf',
        'ReferenceLeaf',
        'HookLeaf',
        'PureLeaf',
        'MemoLeaf',
        'ContextLeaf',
        'PlainLeaf',
        'DynamicLeaf',
      ],
    });
    observer.subscribe((event) => events.push(event));
    const started = observer.start('initial');
    assert.equal(started.status, 'tracking');
    const steps = await observeSteps(Renderer, scenario, events);
    verifySteps(steps, version);
    assert.equal(observer.reset('next').status, 'tracking');
    const offset = events.length;
    await Renderer.act(async () => {
      scenario.controls.hook();
    });
    assert(
      events
        .slice(offset)
        .some(
          (event) =>
            event.displayName === 'HookLeaf' &&
            event.renderCount === 1 &&
            event.baselineId === 'next',
        ),
    );
    const originalCommit = hook.onCommitFiberRoot;
    observer.stop();
    assert.notEqual(hook.onCommitFiberRoot, originalCommit);
    const stoppedCount = events.length;
    await Renderer.act(async () => {
      scenario.controls.prop();
    });
    assert.equal(events.length, stoppedCount);
    return {
      react: version,
      backends: started.backends,
      passed: true,
      steps,
      reset: true,
      stop: true,
    };
  } finally {
    observer?.dispose();
    tree?.unmount();
    if (original) Object.defineProperty(globalThis, '__REACT_DEVTOOLS_GLOBAL_HOOK__', original);
    else Reflect.deleteProperty(globalThis, '__REACT_DEVTOOLS_GLOBAL_HOOK__');
  }
}
async function observeSteps(Renderer, scenario, events) {
  const steps = [];
  for (const operation of [
    'prop',
    'hook',
    'class',
    'reference',
    'context',
    'mount',
    'prop',
    'unmount',
  ]) {
    const offset = events.length;
    await Renderer.act(async () => {
      scenario.controls[operation]();
    });
    steps.push({ operation, events: events.slice(offset) });
  }
  return steps;
}
function verifySteps(steps, version) {
  const event = (step, name) => steps[step].events.find((event) => event.displayName === name);
  assert(
    event(0, 'PropLeaf')?.changes.some(
      (change) =>
        change.field === 'value' && change.before.text === '0' && change.after.text === '1',
    ),
  );
  assert.equal(event(0, 'MemoLeaf'), undefined);
  assert.equal(event(0, 'PureLeaf'), undefined);
  assert(
    event(0, 'PlainLeaf')?.causes.some(
      (cause) => cause.kind === 'parent' && cause.confidence === 'possible',
    ),
  );
  assert.equal(event(1, 'HookLeaf')?.renderCount, 1);
  assert(
    event(1, 'HookLeaf').changes.some(
      (change) =>
        change.category === 'hooks' && change.before.text === '0' && change.after.text === '1',
    ),
  );
  assert(
    event(2, 'PureLeaf')?.changes.some(
      (change) =>
        change.category === 'state' && change.before.text === '0' && change.after.text === '1',
    ),
  );
  assert(
    event(3, 'ReferenceLeaf')?.changes.some((change) => change.comparison === 'reference-only'),
  );
  assert(
    event(4, 'ContextLeaf')?.causes.some(
      (cause) => cause.kind === (version.startsWith('18.') ? 'context' : 'unknown'),
    ),
  );
  assert.equal(event(5, 'DynamicLeaf')?.mountCount, 1);
  assert.equal(event(5, 'DynamicLeaf')?.renderCount, 0);
  assert.equal(event(6, 'DynamicLeaf')?.mountCount, 1);
  assert.equal(event(6, 'DynamicLeaf')?.renderCount, 1);
  assert(steps[7].events.some((event) => event.kind === 'renders.unmounted'));
}
