import { execFile } from 'node:child_process';
import { realpath, stat, readFile } from 'node:fs/promises';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { z } from 'zod';
import { editorPreferencesSchema } from '@bkb/protocol';

const sourceLocationSchema = z
  .object({
    file: z
      .string()
      .min(1)
      .max(4096)
      .refine((value) => !value.includes('\0')),
    line: z.number().int().min(1).max(10_000_000),
    column: z.number().int().min(1).max(10_000_000),
  })
  .strict();
export type SourceLocation = z.infer<typeof sourceLocationSchema>;
export type EditorCommandRunner = (command: string, arguments_: string[]) => Promise<void>;

export async function resolveProjectSource(
  verifiedProjectRoot: string,
  input: unknown,
): Promise<SourceLocation> {
  const source = sourceLocationSchema.parse(input);
  const root = await realpath(verifiedProjectRoot);
  const file = await realpath(resolve(root, source.file));
  const pathFromRoot = relative(root, file);
  if (
    !pathFromRoot ||
    isAbsolute(pathFromRoot) ||
    pathFromRoot === '..' ||
    pathFromRoot.startsWith('..' + sep)
  )
    throw new Error('The source file is outside the selected project.');
  const information = await stat(file);
  if (!information.isFile() || information.size > 4 * 1024 * 1024)
    throw new Error('The source must be a regular text file no larger than 4 MiB.');
  const contents = await readFile(file, 'utf8');
  if (contents.includes('\0')) throw new Error('The source file contains binary data.');
  const selectedLine = contents.split(/\r?\n/)[source.line - 1];
  if (selectedLine === undefined || source.column > selectedLine.length + 1)
    throw new Error('The source location is no longer present in the file.');
  return { ...source, file };
}

export async function openSourceInEditor(
  verifiedProjectRoot: string,
  input: unknown,
  preferences: unknown,
  runCommand: EditorCommandRunner = runEditorCommand,
): Promise<SourceLocation> {
  const source = await resolveProjectSource(verifiedProjectRoot, input);
  await runConfiguredEditor(source, preferences, runCommand);
  return source;
}

export async function runConfiguredEditor(
  source: SourceLocation,
  preferences: unknown,
  runCommand: EditorCommandRunner = runEditorCommand,
): Promise<void> {
  const editor = editorPreferencesSchema.parse(preferences);
  const presets = { vscode: 'code', cursor: 'cursor', windsurf: 'windsurf' };
  const command = editor.kind === 'custom' ? editor.executable : presets[editor.kind];
  const placeholders = {
    file: source.file,
    line: String(source.line),
    column: String(source.column),
  };
  const arguments_ = editor.arguments.map((argument) =>
    argument.replace(
      /\{(file|line|column)\}/g,
      (_match, key: 'file' | 'line' | 'column') => placeholders[key],
    ),
  );
  await runCommand(command, arguments_);
}

function runEditorCommand(command: string, arguments_: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile(
      command,
      arguments_,
      { shell: false, timeout: 10000, maxBuffer: 65536, windowsHide: true },
      (error) => {
        if (error)
          reject(
            new Error('The editor command failed. Check the executable and its CLI arguments.', {
              cause: error,
            }),
          );
        else resolve();
      },
    );
  });
}
