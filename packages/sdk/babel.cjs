'use strict';
const { existsSync, readFileSync } = require('node:fs');
const { resolve, isAbsolute, dirname, join } = require('node:path');
const sourceMetadata = require('./inspector/babel.cjs');
const automaticImages = require('./images/babel.cjs');
const createWrapper = require('./wrap.cjs');
const { configSource } = require('./bkb-data.cjs');
const { pluginRules } = createWrapper;

const MARKER = '__BKB_REGISTRATION__';
const REGISTER_FILE = /[\\/]@bkbdev[\\/]core[\\/]dist[\\/]register\.c?js$/;
const DEFAULT_CONFIG = 'bkb.config.json';
const ASYNC_STORAGE = '@react-native-async-storage/async-storage';
const EXPO_IMAGE = 'expo-image';

// The file Metro loads for a package: its `react-native` entry when it names one, else `main`.
function metroEntry(root, name) {
  const manifestPath = require.resolve(name + '/package.json', { paths: [root] });
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const field =
    typeof manifest['react-native'] === 'string' ? manifest['react-native'] : manifest.main;
  const base = join(dirname(manifestPath), field || 'index.js');
  const found = ['', '.js', '.ts', '.tsx', '/index.js'].map((tail) => base + tail).find(existsSync);
  return { entry: found || require.resolve(name, { paths: [root] }), version: manifest.version };
}

// A package the project has installed, or null. Detection reads the installed package, so a
// library that is only listed but not installed is ignored.
function installed(root, name) {
  try {
    return metroEntry(root, name);
  } catch {
    return null;
  }
}

// The image components the project can use: React Native's own, and expo-image when installed.
// Platform is added at run time from the app's react-native module.
function imageProviders(root) {
  const reactNative = installed(root, 'react-native');
  if (!reactNative) return null;
  const providers = [{ providerId: 'react-native-image', version: reactNative.version }];
  const expo = installed(root, EXPO_IMAGE);
  if (expo) providers.push({ providerId: 'expo-image', version: expo.version });
  return providers;
}

// The module that bundled image files register themselves with. React Native 0.80+ exposes
// it as `react-native/asset-registry`; older versions keep it under Libraries/Image.
function assetRegistryEntry(root) {
  for (const name of [
    'react-native/asset-registry',
    'react-native/Libraries/Image/AssetRegistry',
  ]) {
    try {
      return require.resolve(name, { paths: [root] });
    } catch {
      // try the next location
    }
  }
  return null;
}

function quoted(value) {
  return JSON.stringify(value);
}

// Absolute paths, resolved from the project root: a package manager with an isolated layout
// (pnpm) does not let `@bkbdev/core` see the app's react-native or the BKB plugin packages.
function registrationSource(root, options) {
  const configPath = resolve(root, process.env.BKB_CONFIG || options.config || DEFAULT_CONFIG);
  const native = require.resolve('react-native', { paths: [root] });
  // The file Metro would load, not Node's CJS entry: Metro before 0.7x cannot load `.cjs`.
  const plugins = (options.bkbPlugins || []).map((name) => metroEntry(root, name).entry);
  const storage = options.storage === false ? null : installed(root, ASYNC_STORAGE);
  const images = options.images === false ? null : imageProviders(root);
  const registry = options.assets === false ? null : assetRegistryEntry(root);
  const switches = {
    inspector: options.inspector !== false,
    reload: options.reload !== false,
    console: options.console !== false,
    network: options.network !== false,
    nativeNetwork: options.nativeNetwork !== false,
    images: options.images !== false,
  };
  return (
    '({ config: ' +
    configSource(root, configPath) +
    ', native: require(' +
    quoted(native) +
    '), plugins: [' +
    plugins.map((path) => 'require(' + quoted(path) + ')').join(', ') +
    '], storage: ' +
    (storage
      ? '{ load: function () { return require(' +
        quoted(storage.entry) +
        '); }, version: ' +
        quoted(storage.version) +
        ' }'
      : 'null') +
    ', assetRegistry: ' +
    (registry ? '{ load: function () { return require(' + quoted(registry) + '); } }' : 'null') +
    ', images: ' +
    (images ? quoted(images) : 'null') +
    ', options: ' +
    quoted(switches) +
    ' })'
  );
}

// Development bundles only: the registration is filled in for a Metro development build
// and is `null` for release builds, Jest and every other tool that loads this Babel config.
// Metro on RN 0.62/0.70 passes no dev flag, so NODE_ENV (set by the RN CLI) decides there.
module.exports = function bkbBabelPlugin(api, options = {}) {
  const env = api.env();
  const active = api.caller(
    (caller) =>
      !!caller &&
      caller.name === 'metro' &&
      (typeof caller.isDev === 'boolean' ? caller.isDev : env === 'development'),
  );
  const callerRoot = api.caller((caller) =>
    caller && typeof caller.projectRoot === 'string' ? caller.projectRoot : '',
  );
  const useSource = active && options.source !== false;
  const useImages = active && options.images !== false;
  const useWrap = active && (options.bkbPlugins || []).length > 0;
  const rulesByRoot = new Map();
  const rulesFor = (root) => {
    if (!rulesByRoot.has(root)) rulesByRoot.set(root, pluginRules(root, options.bkbPlugins));
    return rulesByRoot.get(root);
  };
  return {
    name: 'bkb-core',
    visitor: {
      Program: {
        enter(path, state) {
          const root = options.projectRoot || callerRoot || state.file.opts.cwd;
          if (!isAbsolute(root))
            throw new Error('@bkbdev/core/babel needs an absolute project root.');
          if (REGISTER_FILE.test(state.filename || ''))
            replaceMarker(api, path, active, root, options);
          else {
            if (useSource) state.bkbSource = sourceMetadata(api, { root }).visitor;
            if (useImages) state.bkbImages = automaticImages(api, { root }).visitor;
            if (useWrap) {
              const wrapper = createWrapper(api, { root, rules: rulesFor(root) });
              if (wrapper.appliesTo(state.filename)) state.bkbWrap = wrapper;
            }
          }
        },
        exit(path, state) {
          if (state.bkbWrap) state.bkbWrap.finish(path, state);
        },
      },
      CallExpression(path, state) {
        if (state.bkbWrap) state.bkbWrap.visitor.CallExpression(path, state);
      },
      NewExpression(path, state) {
        if (state.bkbWrap) state.bkbWrap.visitor.NewExpression(path, state);
      },
      JSXOpeningElement(path, state) {
        if (state.bkbSource) state.bkbSource.JSXOpeningElement(path, state);
      },
      JSXElement(path, state) {
        if (state.bkbImages) state.bkbImages.JSXElement(path, state);
      },
    },
  };
};

function replaceMarker(api, programPath, active, root, options) {
  const replacement = active
    ? api.template.expression.ast(registrationSource(root, options))
    : api.types.nullLiteral();
  programPath.traverse({
    Identifier(path) {
      if (path.node.name === MARKER && path.isReferencedIdentifier())
        path.replaceWith(api.types.cloneNode(replacement));
    },
  });
}
