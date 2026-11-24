import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { StepResult } from '../result';
import { appendProperty, findProperty, parseJsonDocument, replaceNode } from './ast-edit';
import { applyFile, changedStatus, tense } from './context';
import type { InitContext } from './context';
import { resolveEntry } from './entry-resolve';
import type { EntryTarget } from './entry-resolve';
import { findModuleFile } from './entry-resolve';
import { readNativeEntryNames } from './native-entry';
import type { ProjectInfo } from './project';

const REGISTER = '@bkb/core/register';
const WRAPPER_FILE = 'index.js';
const step = 'entry';

const REGISTER_MENTION = /['"]@bkb\/core\/register['"]/;
const REGISTER_FIRST =
  /^(?:import\s+['"]@bkb\/core\/register['"]|require\(\s*['"]@bkb\/core\/register['"]\s*\))/;

// Offset of the first statement: after a shebang, comments and "use strict" directives, so a
// `/** @flow */` or `@format` pragma stays first in the file.
export function firstStatementOffset(text: string): number {
  let position = 0;
  const skip = (pattern: RegExp): boolean => {
    const match = pattern.exec(text.slice(position));
    if (!match) return false;
    position += match[0].length;
    return true;
  };
  while (
    skip(/^#![^\n]*/) ||
    skip(/^\s+/) ||
    skip(/^\/\/[^\n]*/) ||
    skip(/^\/\*[\s\S]*?\*\//) ||
    skip(/^(['"])use strict\1;?/)
  );
  return position;
}

function importStatement(text: string, file: string): string {
  const isModule = /\.(ts|tsx|mjs)$/.test(file) || /^\s*(import|export)\s/m.test(text);
  const usesRequire = !isModule && /\brequire\(|module\.exports/.test(text);
  return usesRequire ? `require('${REGISTER}');\n` : `import '${REGISTER}';\n`;
}

async function fileEntryStep(context: InitContext, file: string): Promise<StepResult> {
  const path = join(context.root, file);
  const text = await readFile(path, 'utf8');
  const offset = firstStatementOffset(text);
  if (REGISTER_FIRST.test(text.slice(offset)))
    return {
      step,
      status: 'unchanged',
      message: `${file} already starts with the register import.`,
    };
  if (REGISTER_MENTION.test(text))
    return {
      step,
      status: 'warning',
      message: `${file} imports ${REGISTER} but not as its first statement. Move it to the top so it runs before other code.`,
    };
  const edited = text.slice(0, offset) + importStatement(text, file) + text.slice(offset);
  await applyFile(context, path, edited);
  return {
    step,
    status: changedStatus(context),
    message: `${tense(context, 'Added', 'Would add')} the ${REGISTER} import at the top of ${file}.`,
    files: [file],
  };
}

// Points package.json "main" at the wrapper, keeping the rest of the file as it is.
function withMain(source: string, main: string): string | undefined {
  const document = parseJsonDocument(source);
  if (document?.type !== 'ObjectExpression') return undefined;
  const current = findProperty(document, 'main');
  if (current) return replaceNode(source, current, JSON.stringify(main));
  return appendProperty(source, document, `"main": ${JSON.stringify(main)}`);
}

async function wrapperStep(
  context: InitContext,
  target: Extract<EntryTarget, { kind: 'package' }>,
): Promise<StepResult> {
  if (await findModuleFile(context.root, 'index'))
    return {
      step,
      status: 'manual',
      message: `${WRAPPER_FILE} already exists but is not the app's entry, so BKB left it alone.`,
      instructions: [
        `Add \`import '${REGISTER}';\` as the first line of the file your app starts from.`,
      ],
    };
  const question = `Create ${WRAPPER_FILE} and point package.json "main" at it? The app starts from ${target.specifier} today.`;
  if (!context.dryRun && !(await context.confirm(question)))
    return {
      step,
      status: 'manual',
      message: 'The entry was not changed (it needs a new index.js and a package.json edit).',
      instructions: [
        `Create ${WRAPPER_FILE}: import '${REGISTER}'; import '${target.specifier}';`,
        `Set "main": "${WRAPPER_FILE}" in package.json.`,
      ],
    };
  const packagePath = join(context.root, 'package.json');
  const edited = withMain(await readFile(packagePath, 'utf8'), WRAPPER_FILE);
  if (!edited) return { step, status: 'manual', message: 'package.json could not be parsed.' };
  await applyFile(
    context,
    join(context.root, WRAPPER_FILE),
    `import '${REGISTER}';\nimport '${target.specifier}';\n`,
  );
  await applyFile(context, packagePath, edited);
  return {
    step,
    status: changedStatus(context),
    message: `${tense(context, 'Created', 'Would create')} ${WRAPPER_FILE} (register first, then ${target.specifier}) and ${tense(context, 'pointed', 'point')} "main" at it.`,
    files: [WRAPPER_FILE, 'package.json'],
  };
}

// Makes `import '@bkb/core/register'` the first statement the app runs.
export async function entryStep(context: InitContext, info: ProjectInfo): Promise<StepResult> {
  const target = await resolveEntry(info, await readNativeEntryNames(info.root));
  if (target.kind === 'file') return fileEntryStep(context, target.file);
  if (target.kind === 'package') return wrapperStep(context, target);
  return {
    step,
    status: 'manual',
    message: target.reason,
    instructions: [
      `Add \`import '${REGISTER}';\` as the first line of the file your app starts from.`,
    ],
  };
}
