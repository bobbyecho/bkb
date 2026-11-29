import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { PAIRING_FILE } from '@bkb/protocol/bkb-config';
import { configIssues, describeIssue } from '@bkb/protocol/bkb-config-schema';
import type { Project } from '@bkb/protocol/models';
import { invalidConfig } from './pairing-file';

// The file as it is on disk, for the editor in Projects. A missing file reads as empty text.
export async function readConfigText(project: Project): Promise<string> {
  return readFile(join(project.root, PAIRING_FILE), 'utf8').catch(() => '');
}

// Writes the text the owner typed, as typed, when it is a JSON object that passes the schema.
// The editor checks the same rules as the owner types; this check is the one that counts.
export async function writeConfigText(project: Project, text: string): Promise<void> {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    throw new Error(invalidConfig(text, error), { cause: error });
  }
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error(`${PAIRING_FILE} must be a JSON object.`);
  const [issue] = configIssues(value);
  if (issue) throw new Error(`${PAIRING_FILE} is invalid · ${describeIssue(issue)}`);
  await writeFile(join(project.root, PAIRING_FILE), text.endsWith('\n') ? text : `${text}\n`);
}
