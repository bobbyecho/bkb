import { readFile } from 'node:fs/promises';

const MAX_JSON_FILE_BYTES = 1024 * 1024;

// Parsed content of a JSON file, or undefined when it is missing, too large or not JSON.
// Plain JSON.parse on purpose: the Node 14 command-line tool shares this module.
export async function readJsonFile(path: string): Promise<unknown> {
  try {
    const text = await readFile(path, 'utf8');
    return text.length > MAX_JSON_FILE_BYTES ? undefined : (JSON.parse(text) as unknown);
  } catch {
    return undefined;
  }
}
