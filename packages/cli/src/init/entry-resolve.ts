import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import type { NativeEntryNames } from './native-entry';
import type { ProjectInfo } from './project';

export type EntryTarget =
  // The entry is a file in the project: `file` is relative to the project root.
  | { kind: 'file'; file: string }
  // The entry is a package or a file under node_modules: it needs a wrapper index.js.
  | { kind: 'package'; specifier: string }
  | { kind: 'manual'; reason: string };

const EXTENSIONS = ['', '.js', '.jsx', '.ts', '.tsx'];

async function isFile(path: string): Promise<boolean> {
  return stat(path).then(
    (info) => info.isFile(),
    () => false,
  );
}

export async function findModuleFile(root: string, name: string): Promise<string | undefined> {
  const base = name.replace(/^\.\//, '');
  for (const extension of EXTENSIONS)
    if (await isFile(join(root, base + extension))) return base + extension;
  return undefined;
}

// Interprets package.json "main": a project file, a package (wrapper needed) or unusable.
async function fromMain(root: string, main: string): Promise<EntryTarget> {
  const isLocalPath = main.startsWith('.') || main.startsWith('/');
  const underModules = main.replace(/^\.\//, '').startsWith('node_modules/');
  if (!underModules) {
    const file = await findModuleFile(root, main);
    if (file) return { kind: 'file', file };
    if (isLocalPath)
      return { kind: 'manual', reason: `package.json "main" (${main}) is not a file.` };
    return { kind: 'package', specifier: main };
  }
  return { kind: 'package', specifier: './' + main.replace(/^\.\//, '') };
}

async function expoTarget(info: ProjectInfo): Promise<EntryTarget> {
  if (info.main) return fromMain(info.root, info.main);
  const index = await findModuleFile(info.root, 'index');
  if (index)
    return {
      kind: 'manual',
      reason: `${index} exists, but without "main" in package.json Expo starts from expo/AppEntry, not from it.`,
    };
  return { kind: 'package', specifier: 'expo/AppEntry' };
}

// The React Native CLI loads the module its native projects name ("index" by default), not
// package.json "main". Disagreeing or unreadable native names are never guessed.
async function reactNativeTarget(
  info: ProjectInfo,
  native: NativeEntryNames,
): Promise<EntryTarget> {
  if (native.android && native.ios && native.android !== native.ios)
    return {
      kind: 'manual',
      reason: `Android loads "${native.android}" but iOS loads "${native.ios}".`,
    };
  const name = native.android ?? native.ios;
  if (!name && info.main) return fromMain(info.root, info.main);
  const file = await findModuleFile(info.root, name ?? 'index');
  return file
    ? { kind: 'file', file }
    : { kind: 'manual', reason: `The entry module "${name ?? 'index'}" was not found.` };
}

// Expo's own entry (`.expo/.virtual-metro-entry`) resolves package.json "main"; it is not a
// module name the app owns.
function ownModule(name: string | undefined): string | undefined {
  return name && !name.startsWith('.expo/') ? name : undefined;
}

// A module the native projects name is the entry, whatever the project's tooling: a bare app
// that lists the `expo` package still starts from `index` when MainApplication says so. Only
// without such a name does Expo's `main` decide.
export function resolveEntry(info: ProjectInfo, native: NativeEntryNames): Promise<EntryTarget> {
  const own = { android: ownModule(native.android), ios: ownModule(native.ios) };
  return info.isExpo && !own.android && !own.ios ? expoTarget(info) : reactNativeTarget(info, own);
}
