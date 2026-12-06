# 0012: SQLite plugin, driver adapters first and the database file as fallback

Status: owner-approved on 2026-12-07 (proposed on 2026-12-06, revised on 2026-12-07). The plan
is [SQLITE-PLAN.md](../SQLITE-PLAN.md); the tasks are BKB-239 through BKB-246 in `TODO.md`.
Reopens SQLite, which [decision 0008](0008-state-plugins.md) took out on 2026-11-25, and revises
`docs/PLAN.md`.

## Context

The owner wants a SQLite tool with a table browser and a query log that update by themselves.
Apps reach SQLite through several libraries, and developers must not have to choose an adapter.
The 2026-11-25 spikes ([SDK-SPIKE-RESULTS.md](../SDK-SPIKE-RESULTS.md)) found two routes:
patching a driver at run time, and reading the database file. A file cannot be read when it is
encrypted (SQLCipher), in memory, outside the sandbox or on a physical iPhone, and it never holds
the statements. The library's own open connection has none of these limits.

## Decision

1. The package is `@bkbdev/plugin-sqlite`, installed and listed in `bkbPlugins`; the sidebar's
   Plugins group shows "SQLite" with a check or "Setup".
2. **Adapters are the main source.** An adapter patches one driver so that every statement is
   reported (the query log) and BKB can read through the app's open connections (Tables). Reading
   through the app also covers encrypted and in-memory databases and physical iPhones.
3. The first adapters are `expo-sqlite`, `@op-engineering/op-sqlite` and
   `react-native-sqlite-storage`. Adapters target drivers, not ORMs: Drizzle, TypeORM, Kysely and
   PowerSync are covered through the driver they run on.
4. All adapters ship in the one package and none imports its library. The Babel plugin resolves
   the known libraries from the project root and the plugin installs the matching adapter. The
   developer never names one.
5. Reads through the app run only statements BKB builds (schema queries and paged `SELECT`), so
   they cannot write.
6. **The database file is the fallback** for a library without an adapter: the agent finds SQLite
   files in the sandbox by their header, copies them with `-wal` and `-shm` and reads the copy
   with `node:sqlite`. BKB never writes to a database.
7. Both views update by themselves: a write seen by an adapter refreshes Tables at once; a file
   read through the fallback is re-read when its files change, polled only while the tool is open.
8. A library without an adapter gets a "not available" message in the query log, and in Tables
   only for the files it cannot read. States use `EmptyState` or `StatusNote`, never an
   illustration (DESIGN.md section 1).

## Consequences

- Each adapter carries two duties (capture and read) and must be verified on a device; three
  fixtures limit what can be claimed.
- A read through the app shares the app's connection: it can wait behind the app's statements and
  see rows of an open transaction. This is documented.
- Adding a library is one adapter file and one entry in `bkb.sqlite`; the protocol and the
  desktop do not change.
- File copies live in a temporary directory owned by the agent and are deleted on Clear, on
  disconnect and when the agent stops. Values are shown as they are (decision 0009).
