import { createRequire } from 'module';
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import type { StepResult } from '../result';
import { applyFile, changedStatus, tense } from './context';
import type { InitContext } from './context';
import { BABEL_PLUGIN, addPluginToJson, addPluginToScript } from './babel-edit';
import type { PluginEdit } from './babel-edit';
import type { ProjectInfo } from './project';

const SCRIPT_CONFIGS = ['babel.config.js', 'babel.config.cjs', 'babel.config.mjs'];
const JSON_CONFIGS = ['babel.config.json', '.babelrc', '.babelrc.json'];
const SCRIPT_RC = ['.babelrc.js', '.babelrc.cjs'];

const MANUAL_SNIPPET = [
  `Add '${BABEL_PLUGIN}' to the "plugins" list of your Babel config:`,
  `  plugins: ['${BABEL_PLUGIN}'],`,
];

const EXPO_CONFIG = `module.exports = function (api) {
  api.cache(true);
  return {
    presets: ['babel-preset-expo'],
    plugins: ['${BABEL_PLUGIN}'],
  };
};
`;

async function exists(path: string): Promise<boolean> {
  return stat(path).then(
    () => true,
    () => false,
  );
}

async function firstExisting(root: string, names: string[]): Promise<string | undefined> {
  for (const name of names) if (await exists(join(root, name))) return name;
  return undefined;
}

function editFor(file: string, source: string): PluginEdit {
  if (SCRIPT_CONFIGS.includes(file) || SCRIPT_RC.includes(file)) return addPluginToScript(source);
  return addPluginToJson(source, file === 'package.json');
}

async function applyEdit(
  context: InitContext,
  file: string,
  edit: PluginEdit,
): Promise<StepResult> {
  const step = 'babel';
  if (edit.kind === 'present')
    return {
      step,
      status: 'unchanged',
      message: `${file} already lists ${BABEL_PLUGIN}.`,
    };
  if (edit.kind === 'edited') {
    await applyFile(context, join(context.root, file), edit.text);
    return {
      step,
      status: changedStatus(context),
      message: `${tense(context, 'Added', 'Would add')} ${BABEL_PLUGIN} to the plugins in ${file}.`,
      files: [file],
    };
  }
  const reason = edit.kind === 'manual' ? edit.reason : 'It has no "babel" key.';
  return {
    step,
    status: 'manual',
    message: `${file} was not changed. ${reason}`,
    instructions: MANUAL_SNIPPET,
  };
}

function expoPresetResolves(root: string): boolean {
  try {
    createRequire(join(root, 'package.json')).resolve('babel-preset-expo');
    return true;
  } catch {
    return false;
  }
}

async function createExpoConfig(context: InitContext, info: ProjectInfo): Promise<StepResult> {
  const step = 'babel';
  if (!expoPresetResolves(info.root))
    return {
      step,
      status: 'manual',
      message: 'No Babel config, and babel-preset-expo cannot be resolved from the project.',
      instructions: [
        'Install babel-preset-expo, then create babel.config.js with:',
        ...EXPO_CONFIG.trimEnd()
          .split('\n')
          .map((line) => `  ${line}`),
      ],
    };
  await applyFile(context, join(info.root, 'babel.config.js'), EXPO_CONFIG);
  return {
    step,
    status: changedStatus(context),
    message: `${tense(context, 'Created', 'Would create')} babel.config.js with babel-preset-expo and the BKB plugin.`,
    files: ['babel.config.js'],
  };
}

// Adds the Babel plugin to the project's config file with a text splice at the AST position.
// `babel.config.*` wins over `.babelrc*`, which wins over the package.json "babel" key.
export async function babelStep(context: InitContext, info: ProjectInfo): Promise<StepResult> {
  const names = [...SCRIPT_CONFIGS, ...JSON_CONFIGS, ...SCRIPT_RC];
  const file = (await firstExisting(info.root, names)) ?? 'package.json';
  const source = await readFile(join(info.root, file), 'utf8');
  const edit = editFor(file, source);
  if (file === 'package.json' && edit.kind === 'absent') {
    if (info.isExpo) return createExpoConfig(context, info);
    return {
      step: 'babel',
      status: 'manual',
      message: 'No Babel config was found.',
      instructions: MANUAL_SNIPPET,
    };
  }
  return applyEdit(context, file, edit);
}
