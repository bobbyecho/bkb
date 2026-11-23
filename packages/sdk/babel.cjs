'use strict';
const { existsSync } = require('node:fs');
const { resolve, isAbsolute } = require('node:path');
const sourceMetadata = require('./inspector/babel.cjs');

const MARKER = '__BKB_REGISTRATION__';
const REGISTER_FILE = /[\\/]@bkb[\\/]core[\\/]dist[\\/]register\.c?js$/;
const DEFAULT_CONFIG = 'bkb.config.json';

function quoted(value) {
  return JSON.stringify(value);
}

// Absolute paths, resolved from the project root: a package manager with an isolated layout
// (pnpm) does not let `@bkb/core` see the app's react-native or the BKB plugin packages.
function registrationSource(root, options) {
  const configPath = resolve(root, process.env.BKB_CONFIG || options.config || DEFAULT_CONFIG);
  const native = require.resolve('react-native', { paths: [root] });
  const plugins = (options.bkbPlugins || []).map((name) =>
    require.resolve(name, { paths: [root] }),
  );
  const switches = {
    inspector: options.inspector !== false,
    reload: options.reload !== false,
    console: options.console !== false,
    network: options.network !== false,
  };
  return (
    '({ config: ' +
    (existsSync(configPath) ? 'require(' + quoted(configPath) + ')' : 'null') +
    ', native: require(' +
    quoted(native) +
    '), plugins: [' +
    plugins.map((path) => 'require(' + quoted(path) + ')').join(', ') +
    '], options: ' +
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
  return {
    name: 'bkb-core',
    visitor: {
      Program(path, state) {
        const root = options.projectRoot || callerRoot || state.file.opts.cwd;
        if (!isAbsolute(root)) throw new Error('@bkb/core/babel needs an absolute project root.');
        if (REGISTER_FILE.test(state.filename || ''))
          replaceMarker(api, path, active, root, options);
        else if (useSource) state.bkbSource = sourceMetadata(api, { root }).visitor;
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
