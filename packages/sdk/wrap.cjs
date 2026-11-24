'use strict';
const { existsSync, readFileSync } = require('node:fs');
const { relative, isAbsolute, sep } = require('node:path');

// Call-site rules that a BKB plugin package declares in its package.json:
//   "bkb": { "wrap": [{ "tracker": "trackStore", "from": ["zustand"], "imports": ["create"], "form": "call" }] }
// In a development bundle the Babel plugin wraps every matching expression in the project's own
// files with `tracker(expression, { variable, file, line, column })`, where `tracker` is imported
// from the plugin package. The library's own import is left alone.

const FORMS = ['call', 'new'];

function isRule(rule) {
  return (
    rule &&
    typeof rule.tracker === 'string' &&
    FORMS.includes(rule.form) &&
    Array.isArray(rule.from) &&
    rule.from.length > 0 &&
    rule.from.every((source) => typeof source === 'string') &&
    Array.isArray(rule.imports) &&
    rule.imports.length > 0 &&
    rule.imports.every((name) => typeof name === 'string')
  );
}

// The rules of every listed plugin package, resolved from the project root so that an isolated
// package layout (pnpm) finds them. A package without a "bkb.wrap" entry contributes nothing.
function pluginRules(root, packageNames) {
  const rules = [];
  for (const packageName of packageNames) {
    const manifestPath = require.resolve(packageName + '/package.json', { paths: [root] });
    const declared = JSON.parse(readFileSync(manifestPath, 'utf8')).bkb?.wrap;
    if (declared === undefined) continue;
    if (!Array.isArray(declared) || !declared.every(isRule))
      throw new Error(packageName + ': "bkb.wrap" in package.json is not a list of valid rules.');
    for (const rule of declared) rules.push({ ...rule, packageName });
  }
  return rules;
}

function insideProject(root, filename) {
  if (!filename || !existsSync(root)) return false;
  const file = relative(root, filename);
  return (
    !isAbsolute(file) &&
    file !== '..' &&
    !file.startsWith('..' + sep) &&
    !file.split(sep).includes('node_modules')
  );
}

// The expression whose callee chain starts the call: `create` in `create()(fn)`.
function chainRoot(types, node) {
  let current = node;
  while (types.isCallExpression(current)) current = current.callee;
  return current;
}

// The library function a callee identifier was imported as, or undefined.
function importedName(types, scope, identifier) {
  if (!types.isIdentifier(identifier)) return undefined;
  const binding = scope.getBinding(identifier.name);
  if (!binding || !types.isImportDeclaration(binding.path.parent)) return undefined;
  const specifier = binding.path.node;
  const name = types.isImportDefaultSpecifier(specifier)
    ? 'default'
    : types.isImportSpecifier(specifier)
      ? types.isIdentifier(specifier.imported)
        ? specifier.imported.name
        : specifier.imported.value
      : undefined;
  return name === undefined ? undefined : { source: binding.path.parent.source.value, name };
}

// The variable a wrapped expression is assigned to, only when it is the declaration's value.
function declaredVariable(types, path) {
  const parent = path.parentPath;
  if (!parent.isVariableDeclarator() || parent.node.init !== path.node) return null;
  return types.isIdentifier(parent.node.id) ? parent.node.id.name : null;
}

function matchingRule(rules, form, imported) {
  return rules.find(
    (rule) =>
      rule.form === form &&
      rule.from.includes(imported.source) &&
      rule.imports.includes(imported.name),
  );
}

// Returns Babel visitors for one file. `state.helpers` keeps one imported identifier per
// tracker, so two libraries used in one file call their own trackers.
module.exports = function createWrapper(api, { root, rules }) {
  const types = api.types;
  const wrapped = new WeakSet();

  function wrap(path, state, form) {
    if (wrapped.has(path.node)) return;
    if (form === 'call' && types.isCallExpression(path.parent) && path.parent.callee === path.node)
      return;
    const calleeRoot = form === 'new' ? path.node.callee : chainRoot(types, path.node);
    const imported = importedName(types, path.scope, calleeRoot);
    const rule = imported && matchingRule(rules, form, imported);
    if (!rule) return;
    const key = rule.packageName + '\0' + rule.tracker;
    if (!state.bkbHelpers) state.bkbHelpers = new Map();
    if (!state.bkbHelpers.has(key))
      state.bkbHelpers.set(key, {
        rule,
        id: state.file.path.scope.generateUidIdentifier('bkb_' + rule.tracker),
      });
    const meta = types.valueToNode({
      variable: declaredVariable(types, path),
      file: relative(root, state.filename).split(sep).join('/'),
      line: path.node.loc ? path.node.loc.start.line : null,
      column: path.node.loc ? path.node.loc.start.column + 1 : null,
    });
    const original = path.node;
    wrapped.add(original);
    path.replaceWith(
      types.callExpression(types.cloneNode(state.bkbHelpers.get(key).id), [original, meta]),
    );
  }

  return {
    appliesTo: (filename) => rules.length > 0 && insideProject(root, filename),
    visitor: {
      CallExpression: (path, state) => wrap(path, state, 'call'),
      NewExpression: (path, state) => wrap(path, state, 'new'),
    },
    // Adds the tracker imports once the whole file has been visited.
    finish(programPath, state) {
      if (!state.bkbHelpers) return;
      for (const { rule, id } of state.bkbHelpers.values())
        programPath.unshiftContainer(
          'body',
          types.importDeclaration(
            [types.importSpecifier(id, types.identifier(rule.tracker))],
            types.stringLiteral(rule.packageName),
          ),
        );
    },
  };
};
module.exports.pluginRules = pluginRules;
