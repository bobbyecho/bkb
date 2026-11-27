import assert from 'node:assert/strict';
import { readFile, writeFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
export async function prepareInspectorFixture(fixture, cleanup) {
  const filename = join(fixture.root, 'App.js');
  const original = await readFile(filename);
  const name = 'BkbInspectorSetup' + Date.now();
  const setup = join(fixture.root, name + '.js');
  await writeFile(
    setup,
    `import * as ReactNative from 'react-native';
import {createReactNativeInspector} from '@bkbdev/core/inspector';
import {createLogger} from '@bkbdev/core';
import configuration from './bkb.config.json';
let root;
let suspended = false;
const inspector = createReactNativeInspector({enabled: __DEV__ && configuration.enabled, root: () => suspended ? null : root, native: () => ReactNative});
createLogger({...configuration, enabled: __DEV__ && configuration.enabled, inspector});
export function setInspectorRoot(value) { root = value; }
export function setInspectorSuspended(value) { suspended = value; }
`,
    { flag: 'wx' },
  );
  cleanup.push(() => unlink(setup));
  const index = join(fixture.root, 'index.js');
  const previousIndex = await readFile(index);
  cleanup.push(() => writeFile(index, previousIndex));
  await writeFile(index, "import './" + name + "';\n" + previousIndex.toString());
  let source = "import {setInspectorRoot} from './" + name + "';\n" + original.toString();
  if (source.includes('ref={rootRef}'))
    source = source.replace(
      'ref={rootRef}',
      'ref={node => {rootRef.current = node; setInspectorRoot(node);}}',
    );
  else
    source = source.replace(
      '<SafeAreaView style={styles.screen}>',
      '<SafeAreaView ref={setInspectorRoot} collapsable={false} style={styles.screen}>',
    );
  assert(
    source.includes('ref={setInspectorRoot}') || source.includes('setInspectorRoot(node)'),
    'Inspector probe requires a mounted native root ref.',
  );
  cleanup.push(() => writeFile(filename, original));
  await writeFile(filename, source);
  if (fixture.name === 'rn-062') {
    const babel = join(fixture.root, 'babel.config.js');
    const previous = await readFile(babel);
    const next = previous
      .toString()
      .replace(
        'module.exports = {',
        "module.exports = {plugins: [[require.resolve('@bkbdev/core/inspector/babel'), {root: __dirname}]],",
      );
    cleanup.push(() => writeFile(babel, previous));
    await writeFile(babel, next);
  }
  return name;
}
