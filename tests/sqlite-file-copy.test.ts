import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { writeFileSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  COPY_ATTEMPTS,
  copyDatabase,
  type FileStamp,
  type SandboxSource,
} from '../packages/agent/src/sqlite/copy';
import {
  hasSqliteHeader,
  isCompanionFile,
  looksLikeDatabase,
} from '../packages/agent/src/sqlite/header';
import { candidatesOf } from '../packages/agent/src/sqlite/file-session';
import {
  ANDROID_POLL_MS,
  androidSandbox,
  deviceQuote,
  parseListing,
  parseStamps,
} from '../packages/agent/src/sqlite/android-sandbox';
import type { RunNative } from '../packages/agent/src/native/types';
import { temporaryFolder } from './sqlite-file-harness';

const HEADER = Buffer.from('SQLite format 3\0', 'latin1');
let copies: ReturnType<typeof temporaryFolder>;

beforeEach(() => {
  copies = temporaryFolder('bkb-sqlite-copy-');
});
afterEach(() => {
  copies.remove();
  vi.useRealTimers();
});

it('recognises a database by its header, not its name', () => {
  expect(hasSqliteHeader(Buffer.concat([HEADER, Buffer.from([1, 2])]))).toBe(true);
  expect(hasSqliteHeader(Buffer.from('SQLite format 2\0', 'latin1'))).toBe(false);
  expect(hasSqliteHeader(HEADER.subarray(0, 10))).toBe(false);
  expect(['a.db-wal', 'a.db-shm', 'a.db-journal'].every(isCompanionFile)).toBe(true);
  expect(isCompanionFile('a.db')).toBe(false);
  expect(looksLikeDatabase('cache.sqlite3')).toBe(true);
  expect(looksLikeDatabase('image.png')).toBe(false);
});

it('keeps headed files and database-named files, at most 64', () => {
  const entries = [
    { path: 'files/store', bytes: 4096, head: HEADER },
    { path: 'files/secret.db', bytes: 4096, head: Buffer.from('encrypted bytes!') },
    { path: 'files/photo.jpg', bytes: 10, head: Buffer.from([0xff, 0xd8]) },
    ...Array.from({ length: 80 }, (_, index) => ({
      path: `databases/${index}.db`,
      bytes: 1,
      head: HEADER,
    })),
  ];
  const candidates = candidatesOf(entries);
  expect(candidates).toHaveLength(64);
  expect(candidates.slice(0, 2).map((entry) => [entry.path, entry.header])).toEqual([
    ['files/store', true],
    ['files/secret.db', false],
  ]);
});

it('neither copies nor lists the databases Android libraries keep for themselves', () => {
  const entry = (path: string) => ({ path, bytes: 4096, head: HEADER });
  const candidates = candidatesOf([
    entry('files/SQLite/delivery.db'),
    entry('databases/com.google.android.datatransport.events'),
    entry('databases/AsyncStorage'),
    entry('no_backup/androidx.work.workdb'),
    entry('databases/google_app_measurement_local.db'),
    entry('files/.expo-internal/expo-v4.db'),
  ]);
  expect(candidates.map((candidate) => candidate.path)).toEqual(['files/SQLite/delivery.db']);
});

// A source over plain bytes whose database "changes" during the first `busy` copies.
function changingSource(busy: number): SandboxSource & { copies: number } {
  let modified = 1;
  const source = {
    copies: 0,
    place: 'test',
    list: () => Promise.resolve([]),
    stamps: (paths: string[]) =>
      Promise.resolve(
        new Map<string, FileStamp>(
          paths.map((path) => [
            path,
            path.endsWith('-shm') || path.endsWith('-wal') ? null : { bytes: 4, modified },
          ]),
        ),
      ),
    copy: (_path: string, destination: string) => {
      source.copies += 1;
      if (source.copies <= busy) modified += 1;
      writeFileSync(destination, 'data');
      return Promise.resolve();
    },
    watch: () => () => undefined,
  };
  return source;
}

it('copies again while the app writes and keeps the copy taken at a steady moment', async () => {
  const source = changingSource(2);
  const destination = join(copies.path, 'x.db');
  const copied = await copyDatabase(source, 'files/x.db', destination);
  expect(source.copies).toBe(3);
  expect(copied.bytes).toBe(4);
  expect(readFileSync(destination, 'utf8')).toBe('data');
});

it('gives up after three attempts and leaves no partial copy', async () => {
  const source = changingSource(COPY_ATTEMPTS);
  const destination = join(copies.path, 'x.db');
  await expect(copyDatabase(source, 'files/x.db', destination)).rejects.toThrow(
    'The app kept writing while x.db was copied.',
  );
  expect(source.copies).toBe(COPY_ATTEMPTS);
  expect(existsSync(destination)).toBe(false);
});

it('parses the device listing and stamps, ignoring malformed lines', () => {
  const listing = [
    `4096 1700000000|${HEADER.toString('hex')}|databases/app.db`,
    '12 1700000001|6869|files/with space.db',
    'garbage line',
    'x 1|zz|files/bad',
  ].join('\n');
  expect(
    parseListing(listing).map((entry) => [entry.path, entry.bytes, hasSqliteHeader(entry.head)]),
  ).toEqual([
    ['databases/app.db', 4096, true],
    ['files/with space.db', 12, false],
  ]);
  const stamps = parseStamps('4096 1700000000 databases/app.db\n', [
    'databases/app.db',
    'databases/app.db-wal',
  ]);
  expect(stamps.get('databases/app.db')).toEqual({ bytes: 4096, modified: 1700000000000 });
  expect(stamps.get('databases/app.db-wal')).toBeNull();
});

it('quotes paths for the device shell and refuses an app id it cannot pass safely', () => {
  expect(deviceQuote("it's")).toBe("'it'\\''s'");
  expect(() => androidSandbox('android:emulator-5554', 'com.app; rm -rf /', vi.fn())).toThrow();
});

it('lists through run-as and polls once per second until the watch stops', async () => {
  vi.useFakeTimers();
  const run = vi.fn<RunNative>(() => Promise.resolve(''));
  const source = androidSandbox('android:emulator-5554', 'com.example.app', run);
  await source.list();
  expect(run.mock.calls[0]?.[1].slice(0, 3)).toEqual(['-s', 'emulator-5554', 'shell']);
  expect(run.mock.calls[0]?.[1][3]).toMatch(/^run-as com\.example\.app sh -c '/);
  const check = vi.fn();
  const stop = source.watch(['databases/app.db'], check);
  vi.advanceTimersByTime(ANDROID_POLL_MS * 3);
  expect(check).toHaveBeenCalledTimes(3);
  stop();
  vi.advanceTimersByTime(ANDROID_POLL_MS * 3);
  expect(check).toHaveBeenCalledTimes(3);
});
