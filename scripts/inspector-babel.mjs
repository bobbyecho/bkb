import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { readFile } from 'node:fs/promises';

for (const name of ['rn-070', 'expo-058']) {
  const root = resolve('fixtures', name);
  const requireFixture = createRequire(resolve(root, 'package.json'));
  const babel = requireFixture('@babel/core');
  const filename = resolve(root, 'InspectorTarget.js');
  const source = await readFile(filename, 'utf8');
  const configuration = { configFile: resolve(root, 'babel.config.js'), babelrc: false };
  const development = babel.transformSync(source, {
    ...configuration,
    filename,
    envName: 'development',
  });
  assert.match(development.code, /__bkbSource/);
  assert.match(development.code, /file:\s*"InspectorTarget.js"/);
  const production = babel.transformSync(source, {
    ...configuration,
    filename,
    envName: 'production',
  });
  assert.doesNotMatch(production.code, /__bkbSource/);
  const external = babel.transformSync(source, {
    ...configuration,
    filename: resolve(root, 'node_modules/example/Target.js'),
    envName: 'development',
  });
  assert.doesNotMatch(external.code, /__bkbSource/);
  verifySourceRoots(babel, root, source);
  console.log(
    name + ': development source metadata, production exclusion, dependency exclusion passed.',
  );
}
function verifySourceRoots(babel, root, source) {
  const shared = resolve(root, '../../packages/inspector-test-shared');
  const plugin = resolve('packages/sdk/inspector/babel.cjs');
  const options = { root, sourceRoots: [shared] };
  const transform = (filename, envName = 'development') =>
    babel.transformSync(source, {
      filename,
      envName,
      configFile: false,
      babelrc: false,
      parserOpts: { plugins: ['jsx'] },
      plugins: [[plugin, options]],
    }).code;
  assert.match(transform(resolve(shared, 'Shared.js')), /__bkbSource/);
  assert.match(
    transform(resolve(shared, 'Shared.js')),
    /\.\.\/\.\.\/packages\/inspector-test-shared\/Shared.js/,
  );
  assert.doesNotMatch(transform(resolve(shared, 'Shared.js'), 'production'), /__bkbSource/);
  assert.doesNotMatch(transform(resolve(shared, '../unlisted/Shared.js')), /__bkbSource/);
  assert.doesNotMatch(
    transform(resolve(shared, 'node_modules/dependency/Shared.js')),
    /__bkbSource/,
  );
  assert.throws(
    () =>
      babel.transformSync(source, {
        filename: resolve(shared, 'Shared.js'),
        configFile: false,
        babelrc: false,
        plugins: [[plugin, { root, sourceRoots: ['relative'] }]],
      }),
    /absolute paths/,
  );
}
