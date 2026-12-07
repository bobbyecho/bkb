// Recognising SQLite database files in an app's sandbox by their first bytes, not their names.

// Every SQLite 3 database starts with these 16 bytes (https://www.sqlite.org/fileformat.html).
export const SQLITE_HEADER = Buffer.from('SQLite format 3\0', 'latin1');

const COMPANION_SUFFIXES = ['-wal', '-shm', '-journal'];
const DATABASE_NAME = /\.(db|sqlite|sqlite3|db3)$/i;

export function hasSqliteHeader(head: Uint8Array): boolean {
  return head.length >= SQLITE_HEADER.length && SQLITE_HEADER.equals(head.subarray(0, 16));
}

// The write-ahead log, shared memory and rollback journal travel with their database.
export function isCompanionFile(name: string): boolean {
  return COMPANION_SUFFIXES.some((suffix) => name.endsWith(suffix));
}

// Databases Android libraries keep for themselves, not the app: Firebase's transport queue and
// measurement store, WorkManager, AsyncStorage (it has its own tool) and expo-updates. They are
// neither copied nor listed (docs/SQLITE-PLAN.md section 8).
const LIBRARY_DATABASES = [
  /^com\.google\.android\.datatransport\.events$/,
  /^google_app_measurement(_local)?\.db$/,
  /^androidx\.work\.workdb$/,
  /^(AsyncStorage|RKStorage)$/,
  /^expo-v\d+\.db$/,
];

export function isLibraryDatabase(name: string): boolean {
  return LIBRARY_DATABASES.some((pattern) => pattern.test(name));
}

// A name that suggests a database; without the header it is listed as not readable.
export function looksLikeDatabase(name: string): boolean {
  return DATABASE_NAME.test(name);
}
