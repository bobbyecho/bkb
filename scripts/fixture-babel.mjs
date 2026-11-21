import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parse } from 'acorn';

const root = resolve('fixtures/rn-062');
const fixtureRequire = createRequire(resolve(root, 'package.json'));
const babel = fixtureRequire('@babel/core');
const transformer = fixtureRequire('metro-react-native-babel-transformer');
const filename = fixtureRequire.resolve('react-native/Libraries/Blob/URL.js');
const source = await readFile(filename, 'utf8');
const transformed = transformer.transform({
  filename,
  src: source,
  options: {
    projectRoot: root,
    dev: true,
    hot: true,
    inlineRequires: false,
    experimentalImportSupport: false,
    platform: 'android',
  },
});
assert(transformed.ast, 'The real Metro transformer must produce an AST.');
const output = babel.transformFromAstSync(transformed.ast, source, {
  babelrc: false,
  configFile: false,
});
parse(output.code, { ecmaVersion: 2015, sourceType: 'script' });
assert.match(output.code, /function validateBaseUrl\(url\)/);
console.log(
  'RN 0.62 real Metro transform passed ES2015 parsing after Symbol traversal regression.',
);
