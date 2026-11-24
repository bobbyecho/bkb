import type { BlockStatement, Expression, ObjectExpression, Program, Statement } from 'acorn';
import {
  appendArrayElement,
  appendProperty,
  detectQuote,
  findProperty,
  parseJsonDocument,
  parseScript,
} from './ast-edit';
import type { Quote } from './ast-edit';

export const BABEL_PLUGIN = '@bkb/core/babel';

export type PluginEdit =
  | { kind: 'edited'; text: string }
  | { kind: 'present' }
  | { kind: 'manual'; reason: string }
  // package.json without a "babel" key: there is no Babel configuration in that file.
  | { kind: 'absent' };

type Scope = Array<Statement | Program['body'][number]>;

function declaredValue(scope: Scope, name: string): Expression | undefined {
  for (const statement of scope) {
    if (statement.type !== 'VariableDeclaration') continue;
    for (const declarator of statement.declarations)
      if (declarator.id.type === 'Identifier' && declarator.id.name === name && declarator.init)
        return declarator.init;
  }
  return undefined;
}

function returnedValue(body: BlockStatement): Expression | undefined {
  let value: Expression | undefined;
  for (const statement of body.body)
    if (statement.type === 'ReturnStatement' && statement.argument) value = statement.argument;
  return value;
}

// The config object a Babel config file produces, when it is written plainly: an object, a
// variable holding one, or a function that returns one.
function configObject(node: Expression | undefined, scope: Scope): ObjectExpression | undefined {
  if (!node) return undefined;
  if (node.type === 'ObjectExpression') return node;
  if (node.type === 'Identifier') return configObject(declaredValue(scope, node.name), scope);
  if (node.type === 'ArrowFunctionExpression' && node.body.type !== 'BlockStatement')
    return configObject(node.body, scope);
  if (node.type === 'ArrowFunctionExpression' || node.type === 'FunctionExpression') {
    const body = node.body as BlockStatement;
    return configObject(returnedValue(body), body.body);
  }
  return undefined;
}

function exportedValue(program: Program): Expression | undefined {
  for (const statement of program.body) {
    if (statement.type === 'ExportDefaultDeclaration') return statement.declaration as Expression;
    if (statement.type !== 'ExpressionStatement') continue;
    const { expression } = statement;
    if (expression.type !== 'AssignmentExpression') continue;
    const target = expression.left;
    if (
      target.type === 'MemberExpression' &&
      target.object.type === 'Identifier' &&
      target.object.name === 'module' &&
      target.property.type === 'Identifier' &&
      target.property.name === 'exports'
    )
      return expression.right;
  }
  return undefined;
}

function hasPlugin(source: string, plugins: Expression): boolean {
  return source.slice(plugins.start, plugins.end).includes(BABEL_PLUGIN);
}

function addToObject(
  source: string,
  config: ObjectExpression,
  quote: Quote,
  isJson: boolean,
): PluginEdit {
  const entry = `${quote}${BABEL_PLUGIN}${quote}`;
  const plugins = findProperty(config, 'plugins');
  if (!plugins) {
    const key = isJson ? '"plugins"' : 'plugins';
    return { kind: 'edited', text: appendProperty(source, config, `${key}: [${entry}]`) };
  }
  if (plugins.type !== 'ArrayExpression')
    return { kind: 'manual', reason: '"plugins" is not a plain list.' };
  if (hasPlugin(source, plugins)) return { kind: 'present' };
  return { kind: 'edited', text: appendArrayElement(source, plugins, entry) };
}

// babel.config.js, .babelrc.js and their .cjs/.mjs variants.
export function addPluginToScript(source: string): PluginEdit {
  const program = parseScript(source, 'script') ?? parseScript(source, 'module');
  if (!program) return { kind: 'manual', reason: 'The file could not be parsed.' };
  const config = configObject(exportedValue(program), program.body);
  if (!config) return { kind: 'manual', reason: 'The exported config is not a plain object.' };
  return addToObject(source, config, detectQuote(source, "'"), false);
}

// .babelrc, babel.config.json, or the "babel" key of package.json.
export function addPluginToJson(source: string, inPackageJson: boolean): PluginEdit {
  const document = parseJsonDocument(source);
  if (document?.type !== 'ObjectExpression')
    return { kind: 'manual', reason: 'The file could not be parsed.' };
  const config = inPackageJson ? findProperty(document, 'babel') : document;
  if (!config) return { kind: 'absent' };
  if (config.type !== 'ObjectExpression')
    return { kind: 'manual', reason: 'The "babel" value is not an object.' };
  return addToObject(source, config, '"', true);
}
