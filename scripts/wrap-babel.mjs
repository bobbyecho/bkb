import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtemp, mkdir, writeFile, readFile, rm, realpath, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';

// The call-site wrapping the Babel plugin does for listed BKB plugin packages, run through the
// real `@bkbdev/core/babel` plugin and the Babel of a fixture.
const babel = createRequire(resolve('fixtures/expo-058/package.json'))('@babel/core');
const plugin = resolve('packages/sdk/babel.cjs');
const root = await realpath(await mkdtemp(join(tmpdir(), 'bkb-wrap-')));
try {
  await installPackage(
    '@bkbdev/plugin-zustand',
    await readFile('packages/plugins/zustand/package.json', 'utf8'),
  );
  await installPackage(
    '@bkbdev/plugin-react-query',
    await readFile('packages/plugins/react-query/package.json', 'utf8'),
  );
  await installPackage(
    '@bkbdev/plugin-fake',
    JSON.stringify({
      name: '@bkbdev/plugin-fake',
      version: '0.0.0',
      bkb: {
        wrap: [{ tracker: 'trackFake', from: ['fake-lib'], imports: ['Thing'], form: 'new' }],
      },
    }),
  );
  development();
  queryClients();
  release();
  boundaries();
  optIn();
  twoLibraries();
  await registrationEntry();
  await pnpmLayout();
  await invalidRule();
  console.log('wrap rules: development wrapping, release, dependency and opt-in checks passed.');
} finally {
  await rm(root, { recursive: true, force: true });
}

async function installPackage(name, manifest) {
  const directory = join(root, 'node_modules', name);
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, 'package.json'), manifest);
}

function transform(
  code,
  { file = 'src/store.js', isDev = true, bkbPlugins = ['@bkbdev/plugin-zustand'] } = {},
) {
  return babel.transformSync(code, {
    filename: file.startsWith('/') ? file : join(root, file),
    babelrc: false,
    configFile: false,
    caller: { name: 'metro', isDev, projectRoot: root },
    plugins: [[plugin, { bkbPlugins, source: false, images: false }]],
  }).code;
}

function development() {
  const curried = transform(
    "import { create } from 'zustand';\nexport const useCartStore = create()((set) => ({ n: 0 }));",
  );
  assert.match(curried, /from ["']@bkbdev\/plugin-zustand["']/);
  assert.match(curried, /_bkb_trackStore\(create\(\)\(/);
  assert.match(curried, /variable: "useCartStore"/);
  assert.match(curried, /file: "src\/store\.js"/);
  assert.match(curried, /line: 2/);
  const shapes = [
    ["import create from 'zustand';\nexport const a = create(() => ({}));", /variable: "a"/],
    [
      "import { createStore as make } from 'zustand/vanilla';\nexport const b = make(() => ({}));",
      /variable: "b"/,
    ],
    ["import { create } from 'zustand';\nexport default create(() => ({}));", /variable: null/],
    [
      "import { create } from 'zustand';\nexport const f = () => create(() => ({}));",
      /variable: null/,
    ],
  ];
  for (const [code, expected] of shapes) {
    const output = transform(code);
    assert.match(output, /_bkb_trackStore\(/, code);
    assert.match(output, expected, code);
  }
}

function queryClients() {
  for (const source of ['@tanstack/react-query', 'react-query', '@tanstack/query-core']) {
    const output = transform(
      "import { QueryClient } from '" +
        source +
        "';\nexport const queryClient = new QueryClient();",
      { bkbPlugins: ['@bkbdev/plugin-react-query'] },
    );
    assert.match(output, /from ["']@bkbdev\/plugin-react-query["']/, source);
    assert.match(output, /_bkb_trackQueryClient\(new QueryClient\(\)/, source);
    assert.match(output, /variable: "queryClient"/, source);
  }
  const inState = transform(
    "import { QueryClient } from '@tanstack/react-query';\nexport function Root() { const [c] = useState(() => new QueryClient()); return c; }",
    { bkbPlugins: ['@bkbdev/plugin-react-query'] },
  );
  assert.match(inState, /_bkb_trackQueryClient\(new QueryClient\(\)/);
  assert.match(inState, /variable: null/);
}

function release() {
  const code = "import { create } from 'zustand';\nexport const useCartStore = create(() => ({}));";
  assert.doesNotMatch(transform(code, { isDev: false }), /trackStore|plugin-zustand/);
}

function boundaries() {
  const code = "import { create } from 'zustand';\nexport const s = create(() => ({}));";
  assert.doesNotMatch(transform(code, { file: 'node_modules/lib/index.js' }), /trackStore/);
  assert.doesNotMatch(transform(code, { file: '/somewhere/else/outside.js' }), /trackStore/);
  const other =
    "import { create } from './mine';\nexport const s = create(() => 1);\nconst t = new QueryClient();";
  assert.doesNotMatch(transform(other), /trackStore/);
}

function optIn() {
  const code = "import { create } from 'zustand';\nexport const s = create(() => ({}));";
  assert.doesNotMatch(transform(code, { bkbPlugins: [] }), /trackStore/);
}

function twoLibraries() {
  const output = transform(
    [
      "import { create } from 'zustand';",
      "import { Thing } from 'fake-lib';",
      'export const store = create(() => ({}));',
      'export const thing = new Thing();',
    ].join('\n'),
    { bkbPlugins: ['@bkbdev/plugin-zustand', '@bkbdev/plugin-fake'] },
  );
  assert.match(
    output,
    /import \{ trackStore as (_bkb_trackStore\d*) \} from ["']@bkbdev\/plugin-zustand["']/,
  );
  assert.match(
    output,
    /import \{ trackFake as (_bkb_trackFake\d*) \} from ["']@bkbdev\/plugin-fake["']/,
  );
  assert.match(output, /store = _bkb_trackStore\d*\(create\(/);
  assert.match(output, /thing = _bkb_trackFake\d*\(new Thing\(\)/);
}

// The registration the Babel plugin injects names the file Metro loads for a BKB plugin (its
// `react-native` entry), not Node's CJS entry, which Metro 0.58 (React Native 0.62) cannot load.
async function registrationEntry() {
  await installPackage('react-native', JSON.stringify({ name: 'react-native', main: 'index.js' }));
  await writeFile(join(root, 'node_modules/react-native/index.js'), 'module.exports = {};');
  await installPackage(
    '@bkbdev/plugin-entries',
    JSON.stringify({
      name: '@bkbdev/plugin-entries',
      main: './dist/index.cjs',
      'react-native': './dist/index.js',
    }),
  );
  const dist = join(root, 'node_modules/@bkbdev/plugin-entries/dist');
  await mkdir(dist, { recursive: true });
  await writeFile(join(dist, 'index.cjs'), 'module.exports = {};');
  await writeFile(join(dist, 'index.js'), 'export default {};');
  const output = transform('export const registration = __BKB_REGISTRATION__;', {
    file: 'node_modules/@bkbdev/core/dist/register.js',
    bkbPlugins: ['@bkbdev/plugin-entries'],
  });
  assert.match(output, /plugin-entries\/dist\/index\.js/);
  assert.doesNotMatch(output, /plugin-entries\/dist\/index\.cjs/);
}

// pnpm keeps each package in its own folder under node_modules/.pnpm and links it into the
// project: the plugin packages and react-native are reachable from the project root only through
// symlinks, and a package cannot see its neighbours. Wrapping and registration must still work,
// and the file Metro is given for a library (a real path under .pnpm) must be left alone.
async function pnpmLayout() {
  const project = await realpath(await mkdtemp(join(tmpdir(), 'bkb-pnpm-')));
  try {
    const store = async (folder, name, files) => {
      const real = join(project, 'node_modules/.pnpm', folder, 'node_modules', name);
      await mkdir(join(real, 'dist'), { recursive: true });
      for (const [file, text] of Object.entries(files)) await writeFile(join(real, file), text);
      const link = join(project, 'node_modules', name);
      await mkdir(dirname(link), { recursive: true });
      await symlink(relative(dirname(link), real), link, 'dir');
      return real;
    };
    await store('react-native@0.0.0', 'react-native', {
      'package.json': JSON.stringify({ name: 'react-native', main: 'index.js' }),
      'index.js': 'module.exports = {};',
    });
    const plugin = await store('@bkbdev+plugin-zustand@0.1.0', '@bkbdev/plugin-zustand', {
      'package.json': await readFile('packages/plugins/zustand/package.json', 'utf8'),
      'dist/index.cjs': 'module.exports = {};',
      'dist/index.js': 'export default {};',
    });
    const run = (code, file) =>
      babel.transformSync(code, {
        filename: file,
        babelrc: false,
        configFile: false,
        caller: { name: 'metro', isDev: true, projectRoot: project },
        plugins: [
          [
            resolve('packages/sdk/babel.cjs'),
            { bkbPlugins: ['@bkbdev/plugin-zustand'], source: false, images: false },
          ],
        ],
      }).code;
    const create =
      "import { create } from 'zustand';\nexport const useCartStore = create(() => ({}));";
    assert.match(run(create, join(project, 'src/store.js')), /_bkb_trackStore\(create\(/);
    const inLibrary = join(
      project,
      'node_modules/.pnpm/some-lib@1.0.0/node_modules/some-lib/index.js',
    );
    assert.doesNotMatch(run(create, inLibrary), /trackStore/);
    const registration = run(
      'export const registration = __BKB_REGISTRATION__;',
      join(
        project,
        'node_modules/.pnpm/@bkbdev+core@0.1.0/node_modules/@bkbdev/core/dist/register.js',
      ),
    );
    assert(
      registration.includes(join(plugin, 'dist/index.js')),
      'the plugin is named by its real file',
    );
    assert.doesNotMatch(registration, /index\.cjs/);
  } finally {
    await rm(project, { recursive: true, force: true });
  }
}

async function invalidRule() {
  await installPackage(
    '@bkbdev/plugin-broken',
    JSON.stringify({ name: '@bkbdev/plugin-broken', bkb: { wrap: [{ tracker: 5 }] } }),
  );
  assert.throws(
    () => transform('export const x = 1;', { bkbPlugins: ['@bkbdev/plugin-broken'] }),
    /@bkbdev\/plugin-broken: "bkb\.wrap" in package\.json is not a list of valid rules/,
  );
}
