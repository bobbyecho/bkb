import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import vm from 'node:vm';

const plugin = resolve('packages/sdk/images/babel.cjs');
const source = `
import {Image as Picture, ImageBackground} from 'react-native';
import * as Expo from 'expo-image';
const first = <Picture source={{uri: 'local'}} />;
export function App() { return <ImageBackground><Picture/><Expo.Image/></ImageBackground>; }
export function untouched(Picture) { return <Picture/>; }
Picture.getSize('https://example.test/image');
`;
function verifyExecutable(code, requireFixture) {
  const Image = Object.assign(() => null, { getSize: () => undefined });
  const jsx = (type, props) => ({ type, props });
  vm.runInNewContext(
    code,
    {
      exports: {},
      React: { createElement: jsx },
      require: (name) => {
        if (name === 'react-native' || name === 'expo-image')
          return { Image, ImageBackground: Image };
        if (name === '@bkbdev/core/images/automatic')
          return { automaticImage: (component) => component };
        if (name === 'react/jsx-runtime' || name === 'react/jsx-dev-runtime')
          return { jsx, jsxs: jsx, jsxDEV: jsx };
        return requireFixture(name);
      },
    },
    { timeout: 1000 },
  );
}
function verify(name) {
  const root = resolve('fixtures', name);
  const requireFixture = createRequire(resolve(root, 'package.json'));
  const babel = requireFixture('@babel/core');
  const configuration = {
    configFile: resolve(root, 'babel.config.js'),
    babelrc: false,
    plugins: [[plugin, { root }]],
    filename: resolve(root, 'AutomaticImages.js'),
  };
  const development = babel.transformSync(source, {
    ...configuration,
    envName: 'development',
  }).code;
  verifyExecutable(development, requireFixture);
  assert.match(development, /images\/automatic/);
  assert.equal((development.match(/["']react-native-image["']/g) ?? []).length, 3);
  assert.equal((development.match(/["']expo-image["']/g) ?? []).length, 2);
  assert.match(development, /\.getSize\(/);
  assert.match(development, /AutomaticImages.js/);
  assert.doesNotMatch(
    babel.transformSync(source, { ...configuration, envName: 'production' }).code,
    /images\/automatic/,
  );
  assert.doesNotMatch(
    babel.transformSync(source, {
      ...configuration,
      filename: resolve(root, 'node_modules/example/Image.js'),
      envName: 'development',
    }).code,
    /images\/automatic/,
  );
  console.log(
    name +
      ': automatic named/namespace JSX, shadowed bindings, static API, production and dependency exclusion passed.',
  );
}
for (const name of ['rn-070', 'expo-058', 'rn-062']) verify(name);
