import { spawn } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import type { Readable } from 'node:stream';
import { androidSerial } from '../native/android';
import { NATIVE_APP_ID } from '../native/platform';
import type { RunNative } from '../native/types';
import type { FileStamp, SandboxEntry, SandboxSource } from './copy';

// An Android app's sandbox read through `adb run-as`, which works for debuggable builds only.
// run-as starts in the app's data directory, so every path here is relative to it.

export const ANDROID_POLL_MS = 1000;
const LISTED_FILES = 256;
const DIRECTORIES = ['files', 'databases', 'no_backup'];

// Quotes one argument for the device shell, which re-parses what `adb shell` passes it.
export function deviceQuote(value: string): string {
  return "'" + value.replaceAll("'", "'\\''") + "'";
}

// One line per file: "<bytes> <seconds>|<first 16 bytes in hex>|<path>". The companions of a
// database are skipped on the device so they do not count against the limit.
export const LIST_SCRIPT = [
  `for d in ${DIRECTORIES.join(' ')}; do [ -d "$d" ] && find "$d" -type f; done 2>/dev/null`,
  `grep -v -e '-wal$' -e '-shm$' -e '-journal$'`,
  `head -n ${LISTED_FILES}`,
  `while IFS= read -r f; do printf '%s|%s|%s\\n' "$(stat -c '%s %Y' "$f")" "$(head -c 16 "$f" | od -An -tx1 | tr -d ' \\n')" "$f"; done`,
].join(' | ');

export function parseListing(output: string): SandboxEntry[] {
  return output.split('\n').flatMap((line) => {
    const first = line.indexOf('|');
    const second = line.indexOf('|', first + 1);
    if (first < 0 || second < 0) return [];
    const bytes = Number(line.slice(0, first).split(' ')[0]);
    const hex = line.slice(first + 1, second);
    const path = line.slice(second + 1);
    if (!Number.isSafeInteger(bytes) || !/^[0-9a-f]*$/.test(hex) || !path) return [];
    return [{ path, bytes, head: Buffer.from(hex, 'hex') }];
  });
}

export function parseStamps(output: string, paths: string[]): Map<string, FileStamp> {
  const stamps = new Map<string, FileStamp>(paths.map((path) => [path, null]));
  for (const line of output.split('\n')) {
    const match = /^(\d+) (\d+) (.+)$/.exec(line);
    if (match?.[3] && stamps.has(match[3]))
      stamps.set(match[3], { bytes: Number(match[1]), modified: Number(match[2]) * 1000 });
  }
  return stamps;
}

// Writes `stream` to the file `to`. A file that cannot be written (its folder was deleted
// because the watch ended meanwhile) rejects: an unhandled stream error would stop the agent.
export function writeStreamTo(stream: Readable, to: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const file = createWriteStream(to);
    let failed = false;
    // Kept for every later error too, so none of them is ever unhandled.
    const fail = (error: Error): void => {
      if (failed) return;
      failed = true;
      stream.unpipe(file);
      stream.resume();
      file.destroy();
      reject(error);
    };
    file.on('error', fail);
    stream.on('error', fail);
    file.once('finish', () => resolve());
    stream.pipe(file);
  });
}

function copyThroughRunAs(serial: string, appId: string, path: string, to: string): Promise<void> {
  const command = `run-as ${appId} cat ${deviceQuote(path)}`;
  const child = spawn('adb', ['-s', serial, 'exec-out', command], {
    shell: false,
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  const exited = new Promise<void>((resolve, reject) => {
    child.once('error', () => reject(new Error('adb is not available.')));
    child.once('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error('adb could not copy the file from the app sandbox.'));
    });
  });
  const written = writeStreamTo(child.stdout, to).catch((error: unknown) => {
    child.kill();
    throw error;
  });
  return Promise.all([exited, written]).then(() => undefined);
}

export function androidSandbox(deviceId: string, appId: string, run: RunNative): SandboxSource {
  const serial = androidSerial(deviceId);
  if (!NATIVE_APP_ID.test(appId)) throw new Error('The application ID is not an Android package.');
  const runAs = (script: string) =>
    run('adb', ['-s', serial, 'shell', `run-as ${appId} sh -c ${deviceQuote(script)}`]);
  return {
    place: `the app's files, databases and no_backup folders on ${serial}`,
    list: async () => parseListing(await runAs(LIST_SCRIPT)),
    stamps: async (paths) => {
      const quoted = paths.map(deviceQuote).join(' ');
      return parseStamps(await runAs(`stat -c '%s %Y %n' ${quoted} 2>/dev/null; true`), paths);
    },
    copy: (path, destination) => copyThroughRunAs(serial, appId, path, destination),
    watch: (_paths, check) => {
      const timer = setInterval(check, ANDROID_POLL_MS);
      timer.unref();
      return () => clearInterval(timer);
    },
  };
}
