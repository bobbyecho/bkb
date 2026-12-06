'use strict';
const { resolve, isAbsolute } = require('node:path');
const sourceMetadata = require('./inspector/babel.cjs');
const createWrapper = require('./wrap.cjs');
const { configSource } = require('./bkb-data.cjs');
const { metroEntry, installed, pluginLibraries } = require('./packages.cjs');
const { pluginRules } = createWrapper;

const MARKER = '__BKB_REGISTRATION__';
const REGISTER_FILE = /[\\/]@bkbdev[\\/]core[\\/]dist[\\/]register\.c?js$/;
const DEFAULT_CONFIG = 'bkb.config.json';
const ASYNC_STORAGE = '@react-native-async-storage/async-storage';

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

// A module the app loads only when the SDK asks for it, so a library whose native part is
// missing cannot break app start. Without an entry, `load` returns null.
function lazyModule(found) {
  return (
    '{ load: function () { return ' +
    (found.entry ? 'require(' + quoted(found.entry) + ')' : 'null') +
    '; }, version: ' +
    quoted(found.version) +
    (found.package ? ', package: ' + quoted(found.package) : '') +
    ' }'
  );
}

// Absolute paths, resolved from the project root: a package manager with an isolated layout
// (pnpm) does not let `@bkbdev/core` see the app's react-native or the BKB plugin packages.
function registrationSource(root, options) {
  const configPath = resolve(root, process.env.BKB_CONFIG || options.config || DEFAULT_CONFIG);
  const native = require.resolve('react-native', { paths: [root] });
  // The file Metro would load, not Node's CJS entry: Metro before 0.7x cannot load `.cjs`.
  const plugins = (options.bkbPlugins || []).map((name) => metroEntry(root, name).entry);
  const libraries = pluginLibraries(root, options.bkbPlugins || []);
  const storage = options.storage === false ? null : installed(root, ASYNC_STORAGE);
  const registry = options.assets === false ? null : assetRegistryEntry(root);
  const switches = {
    inspector: options.inspector !== false,
    reload: options.reload !== false,
    console: options.console !== false,
    network: options.network !== false,
    nativeNetwork: options.nativeNetwork !== false,
  };
  return (
    '({ config: ' +
    configSource(root, configPath) +
    ', native: require(' +
    quoted(native) +
    '), plugins: [' +
    plugins.map((path) => 'require(' + quoted(path) + ')').join(', ') +
    '], libraries: [' +
    libraries.map(lazyModule).join(', ') +
    '], storage: ' +
    (storage ? lazyModule(storage) : 'null') +
    ', assetRegistry: ' +
    (registry ? '{ load: function () { return require(' + quoted(registry) + '); } }' : 'null') +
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
