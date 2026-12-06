import type { BkbPlugin } from '@bkbdev/core/register';
import { safely } from './capture';
import { sqliteState } from './hub';
import { sqliteProvider, startSqlite } from './start';

export { onSqliteEvent, droppedSqliteEvents } from './hub';

// Reports the statements of an op-sqlite connection to BKB and returns the same connection (or,
// for `openAsync`, a promise of it). The Babel plugin adds this call around the app's `open(...)`
// and `openAsync(...)` (with the call's location, which it does not need); call it yourself only
// for a connection it cannot see.
export function trackOpSqlite<T>(database: T): T {
  const tracker = sqliteState().opSqliteTracker;
  if (!tracker) return database;
  if (database instanceof Promise)
    return database.then((opened: unknown) => {
      safely(() => tracker(opened));
      return opened;
    }) as unknown as T;
  safely(() => tracker(database));
  return database;
}

// SQLite for the BKB desktop: the tables of every database the app opens and a log of its
// statements. Listing this package in the `bkbPlugins` option of `@bkbdev/core/babel` makes the
// Babel plugin find expo-sqlite, op-sqlite and react-native-sqlite-storage in the project;
// release builds never load it.
const plugin: BkbPlugin = {
  name: 'sqlite',
  extend: ({ libraries }) => {
    startSqlite(libraries ?? []);
    return { pluginProviders: [sqliteProvider()] };
  },
};

export default plugin;
