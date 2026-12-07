# SQLite plugin plan

Status: owner-approved on 2026-12-07 ([decision 0012](decisions/0012-sqlite-plugin.md)). Tasks:
BKB-239 through BKB-246 in `TODO.md`. The wire contract is `packages/protocol/src/sqlite-provider.ts`
(shapes) and `packages/protocol/src/diagnostics/sqlite.ts` (schemas).

How to read it: section 1 records the owner's answers. Section 2 lists the libraries with an
adapter. Section 3 says what BKB can see in each case. Sections 4 to 7 describe detection, the
adapter contract, Tables and the query log. Section 8 is the desktop tool, sections 9 and 10 the
phases and the verification.

## 1. Owner answers

| Question                                 | Answer                                                                                       |
| ---------------------------------------- | -------------------------------------------------------------------------------------------- |
| Order                                    | Tables first, then the query log (2026-12-06)                                                |
| Placement                                | A "SQLite" entry in the Plugins group; the plugin must be installed (2026-12-06)             |
| Updates                                  | Automatic for both Tables and the query log (2026-12-06)                                     |
| Adapters                                 | Needed; ship adapters for the commonly used libraries from the start (2026-12-07)            |
| First libraries                          | expo-sqlite, op-sqlite, react-native-sqlite-storage (2026-12-07)                             |
| Packaging                                | One plugin package; the adapter is picked from the installed library, never by the developer |
| Encrypted databases                      | Read through the app's own connection, which the library opened with its key (2026-12-07)    |
| File reading                             | Kept as the fallback for a library without an adapter (2026-12-07)                           |
| Message for a library without an adapter | Only where the adapter is needed: the query log, and Tables for files it cannot read         |

## 2. Libraries with an adapter

Adapters target drivers, not ORMs. Drizzle, TypeORM, Kysely and PowerSync run on one of these
drivers, so their statements are captured by the driver's adapter; an ORM adapter would capture
the same statement twice. npm downloads in the month to 2026-12-05 are a rough signal (they
include CI and web use).

| Library                       | npm downloads per month | Latest checked | Notes                                                       |
| ----------------------------- | ----------------------- | -------------- | ----------------------------------------------------------- |
| `expo-sqlite`                 | 13.7 million            | 58.0.18        | Expo's own; needs Expo modules                              |
| `@op-engineering/op-sqlite`   | 2.8 million             | 19.0.7         | JSI; whether it builds on RN 0.70 is not known              |
| `react-native-sqlite-storage` | 163 thousand            | 6.0.1          | Older callback and promise API, still in many existing apps |

`react-native-quick-sqlite` is deprecated by its authors and gets no adapter.

## 3. What BKB can see

Each database is read through the first source that works: the app's connection when the
library has an adapter, else a copy of the file.

| Case                                                                    | Tables                       | Query log                     |
| ----------------------------------------------------------------------- | ---------------------------- | ----------------------------- |
| A library with an adapter                                               | Yes, through the app         | Yes                           |
| The same, with a SQLCipher database (`useSQLCipher`, `sqlcipher`)       | Yes, through the app         | Yes                           |
| The same, with an in-memory database (`:memory:`)                       | Yes, through the app         | Yes                           |
| The same, on a physical iPhone or with a file outside the sandbox       | Yes, through the app         | Yes                           |
| A library without an adapter, ordinary file, Android debug or Simulator | Yes, from the file           | "Not available for <library>" |
| A library without an adapter, encrypted or in memory                    | "Not readable for <library>" | "Not available for <library>" |
| A library without an adapter, physical iPhone or non-debuggable build   | No, with the reason          | "Not available for <library>" |

`<library>` is the package name when the plugin recognised it, else "the SQLite library in this
app".

## 4. Package and detection

- `packages/plugins/sqlite` publishes `@bkbdev/plugin-sqlite`, listed in `bkbPlugins`. All
  adapters ship inside it; none imports its library (decision 0007), so an adapter for a library
  the app does not use adds no dependency and stays inert.
- Its `package.json` declares the library packages it knows under `bkb.sqlite`. The Babel plugin
  resolves them from the project root (as for AsyncStorage) and passes each found module to the
  plugin, which installs the matching adapter when `supports(version)` accepts the version.
- The plugin reports, in the hello `plugins` field, each detected library with its version and
  whether its adapter is active. A library the app uses that BKB does not know is not reported;
  the desktop then falls back to the file and the generic wording.

## 5. Adapter contract

```ts
interface SqliteAdapter {
  package: string; // 'expo-sqlite'
  supports(version: string): boolean;
  // Patches the library so every statement on every connection is reported; returns the undo.
  install(module: unknown, emit: (event: SqliteStatementEvent) => void): () => void;
  // The connections the app has open, and read-only access to each (section 6).
  connections(): SqliteConnection[];
}

interface SqliteConnection {
  id: string;
  name: string; // file name, path or ':memory:'
  // Runs one statement BKB built (schema or paged SELECT) and returns its rows.
  read(statement: BkbReadStatement): Promise<SqliteRows>;
}
```

- **Events.** Every adapter emits the same `bkb.sqlite` event: connection, statement, parameters
  (bounded), method, start time, duration, rows returned, changes, last insert row id, error,
  transaction id.
- **Read only.** `read` accepts only statements BKB builds itself: `sqlite_schema`, `PRAGMA
table_info`, `PRAGMA index_list`, `SELECT count(*)` and `SELECT * FROM "<table>" LIMIT ? OFFSET
?`. It never runs text from the desktop, so it cannot write.
- **Shared connection.** A read joins the app's connection queue and can wait behind the app's
  statements; a read that lands inside the app's open transaction sees its uncommitted rows. Both
  are documented. Reads run only while the tool is open, one page at a time.
- **Safety.** Capture never changes results, errors or ordering; a failure inside an adapter is
  counted as a drop and never reaches the app.

### Per library

- **expo-sqlite.** Patch the `SQLiteDatabase` prototype: `execAsync`, `runAsync`,
  `getFirstAsync`, `getAllAsync`, `getEachAsync`, `prepareAsync` and the prepared statement's
  execute, the `*Sync` twins, `withTransactionAsync`, `withExclusiveTransactionAsync`,
  `withTransactionSync`. This also covers `SQLiteProvider` and ORMs on it. Connections are the
  instances seen at open or first use.
- **op-sqlite.** `open()` returns a plain object (`execute`, `executeSync`, `executeBatch`,
  `executeRaw`, `prepareStatement`, `transaction`), so the adapter wraps `open` and the methods of
  each returned connection.
- **react-native-sqlite-storage.** Wrap `openDatabase` and the returned database's
  `executeSql`, `transaction`, `readTransaction` and `sqlBatch`, for both its callback and its
  promise style (`enablePromise`).

## 6. Tables

- **Through the app.** For each connection an adapter reports, the agent asks the app for the
  schema, row counts and pages of 100 rows (ordered by `rowid`, or the primary key for `WITHOUT
ROWID` tables) through the plugin request path React Query uses for Refetch.
- **From the file (fallback).** For a library without an adapter: while the tool is open, the
  agent lists the app's sandbox (Android `adb shell run-as <appId>` under `files`, `databases`
  and `no_backup`; iOS Simulator data container from `xcrun simctl get_app_container`), at most
  64 candidates, skipping `-wal`, `-shm` and `-journal`, keeping files whose first 16 bytes are
  `SQLite format 3\0`. It copies each with its `-wal` and `-shm` into a temporary directory owned
  by the agent (sizes and times compared before and after, up to three retries) and reads the
  copy with `node:sqlite`. A file that looks like a database without the header is listed as not
  readable. A file that is also open through an adapter is shown once, through the app.
- **Values.** A BLOB shows its size and its first bytes in hex; a long text is cut with its full
  length shown. Values are shown as they are (decision 0009). BKB never writes to a database.
- **Automatic updates.** Through the app: a write statement in the query log (`INSERT`,
  `UPDATE`, `DELETE`, `REPLACE`, DDL, or any statement with changes) refreshes the open table at
  once. From the file: the agent reads the size and modification time of the database and its
  `-wal` once per second (Android) or watches them (Simulator), and re-copies on a change. Both
  keep the selection and scroll, and stop when the tool closes or the app disconnects.
- **Clean up.** File copies are deleted on Clear, on disconnect and when the agent stops.

## 7. Query log

One row per statement, as the adapter reported it, oldest first and following the newest while
the reader stays at the end. Statements of one transaction share its id. Pause and Clear work as
in the other plugins. Bounded like the other plugin channels.

## 8. Desktop tool

Revised on 2026-12-07 after the owner's review of the first build (screen recordings); BKB-249 and
BKB-250 carry it out.

- **Sidebar.** "SQLite" in the Plugins group, with a check or "Setup"; Setup installs and lists
  `@bkbdev/plugin-sqlite`.
- **Toolbar.** A `Tables | Query log` SegmentedControl (as React Query's `Queries | Timeline`),
  the search of the current view (tables in Tables, statements in Query log), Pause and Clear.
- **Which databases.** Only the app's own. Databases Android libraries keep for themselves
  (Firebase datatransport and measurement, WorkManager, AsyncStorage, expo-updates) are neither
  copied nor listed; AsyncStorage has its own tool. Tables SQLite, Android and Room keep for
  themselves (`android_metadata`, `room_master_table`, `sqlite_sequence`, `sqlite_stat*`) are not
  listed. Where a database is read from (the app's connection or a file copy) is not shown: a
  database is named by its file name, never its path. An app that opens one file through several
  connections gets one entry, read through the first and refreshed by a write on any of them;
  in-memory databases stay separate.
- **Tables, list.** Each database by file name with its tables and row counts; the toolbar search
  filters this list.
- **Tables, content.** One slim bar: a row search on the left (separate from the table search,
  inside the rows container) and `Rows | Schema` on the right. No table title and no sentence
  about the row count, the path or the source: the selected table in the list says which table it
  is. Switching between Rows and Schema keeps the rows already read, and `Rows | Schema` stays at
  the right edge in both views.
- **Schema.** The columns in declared order: name, declared type (`Any` when none) and only the
  constraints a column has, as badges (Primary key, with its position in a composite key; Not
  null; Default with its value). Then the indexes, SQLite's own `sqlite_autoindex_*` marked
  Automatic. No Kind or Rows facts: the list shows the row count. A line appears only for a view
  or a table without rowid.
- **Rows.** No row-number column; a click anywhere on a row selects it. Columns are as wide as
  their values: text is never cut, except a value longer than about 60 characters (JSON, long
  strings), which is cut with an ellipsis and shown whole in its tooltip and in the detail.
  Every column is left-aligned, numbers and the first column included; `NULL` is muted so it differs from the text "NULL", and the column
  names stay in view while the rows scroll. All pages load by themselves, up to 1,000 rows (a
  note says when a table has more); there is no "Load more" button. The row search matches free
  text in any column and `column:value` tokens (`awb_status_name:ANT`), over the rows read.
- **Row detail.** The same pattern as Network and Console: on a wide pane the detail opens beside
  the rows in a `DetailPanel`; on a narrow pane it opens in place under its row (an accordion),
  so the rows stay on screen, with no separate page and no Back button. The detail lists every
  column with its whole value, separators running edge to edge as in Network; long column names
  wrap at word boundaries. Opening the accordion never moves the table: it neither scrolls the
  rows sideways nor slides under the sticky column names.
- **Query log.** Time (one line, with milliseconds), Database (file name), Operation, Statement
  (the rest of the width, one line), Duration and Rows, all left-aligned (rows returned for a read, rows changed for
  a write, `-` when the library did not say); failed statements in the error colour. The detail
  follows the same wide and narrow behaviour as the rows and has the facts, the full statement
  with Copy, the parameters and the error.
- **States.** No app connected; plugin not installed (Setup); no database found; a database that
  cannot be read (with the reason); query log not available for the detected library. All use
  `EmptyState` or `StatusNote`; no illustration (DESIGN.md section 1).

## 9. Phases

1. **BKB-239 spikes.** `node:sqlite` in Electron 45's utility process (no flag, a WAL copy);
   copying a database with its `-wal` and `-shm` through `run-as` while the app writes; whether
   expo-sqlite and op-sqlite build together in one app (both bundle their own SQLite); where each
   library keeps its files; the expo-sqlite prototype patch, the op-sqlite `open` wrapper and the
   sqlite-storage wrapper on the fixtures; whether op-sqlite builds on RN 0.70.
2. **BKB-240 package and detection.** `@bkbdev/plugin-sqlite`, `bkb.sqlite`, Babel resolution,
   hello report, sidebar entry and Setup steps.
3. **BKB-241 adapter contract and expo-sqlite.** Contract, `bkb.sqlite` events, `read`,
   expo-sqlite adapter.
4. **BKB-242 op-sqlite adapter.**
5. **BKB-243 react-native-sqlite-storage adapter.**
6. **BKB-244 Tables.** Reads through the app, the file fallback, automatic updates, clean-up and
   the Tables view.
7. **BKB-245 Query log.** The Query log view, the write-triggered refresh, the "not available"
   states.
8. **BKB-249 Tables redesign** and **BKB-250 Query log tidy-up**: section 8 as revised on
   2026-12-07.
9. **BKB-246 documentation and checks.** `docs/PLUGINS.md`, `docs/PLAN.md`, DESIGN.md section 8,
   a compatibility record.

## 10. Verification

- Unit tests: each adapter's events (success, error, transaction, prepared statement) and `read`
  against look-alike library objects with the real method names; read-only statement building;
  header detection, copy retry, paging and value bounds; the states of section 3.
- Devices, without new fixture projects: expo-sqlite and op-sqlite on the Expo 58 fixture (one at
  a time if they do not build together), react-native-sqlite-storage on the RN 0.70 fixture, on
  the Android emulator and the iOS Simulator. Checks: tables and rows match what the app wrote; an
  insert shows in the query log and in Tables within two seconds; a SQLCipher database through
  expo-sqlite is readable; an in-memory database is readable; Clear deletes the copies.
- Not claimed without evidence: other library versions, physical iPhones, RN 0.62.

## 11. What was built, and where it differs from this plan (2026-12-07)

- **op-sqlite is wrapped at the call site.** Metro turns op-sqlite's re-exported `open` into a
  getter that cannot be replaced, so the plugin declares a `bkb.wrap` rule for `open` and
  `openAsync` (as Zustand does for `create`) and patches each returned connection. An `open` in a
  library or through a namespace import is not seen; `trackOpSqlite(db)` covers it. op-sqlite is
  detected but never loaded by the plugin.
- **react-native-sqlite-storage** is patched in `lib/sqlite.core.js` (`open`, `addStatement`,
  `run`), which both its callback and promise styles go through; its own `SELECT 1` for lock-free
  transactions is not reported.
- **expo-sqlite transactions** are reported through their `BEGIN`, `COMMIT` and `ROLLBACK`
  statements; an exclusive transaction shows as its own short connection, because expo-sqlite
  opens one.
- **Reads use `sqlite_master`**, not `sqlite_schema`: Android's system SQLite under
  react-native-sqlite-storage can be older than 3.33.
- **`read-schema` says when it was cut** (`truncated`), and the desktop names it under the
  database.
- **Plugin replies may be asynchronous**: the SDK's plugin control channel waits for a promise.
- **The file fallback has its own agent command** (`sqlite-files`: watch, unwatch, clear,
  read-schema, read-rows) and a `sqliteFiles` snapshot field (`packages/protocol/src/sqlite-files.ts`);
  `sqlite` is also a target capability, so the sidebar shows the check or Setup.
- **`node:sqlite`** runs without a flag in Electron 45.3.3's utility process (Node 24.22.3,
  SQLite 3.54.1).
- **Publishing**: `@bkbdev/plugin-sqlite` is in the build, pack, version-sync and publish lists
  (owner, 2026-12-07); it goes out with the next release.
