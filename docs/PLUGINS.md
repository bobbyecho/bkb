# Plugins: Re-renders, Zustand and React Query

BKB plugins add a tool to the desktop for one library your app already uses. You install the
package, list it in the Babel options and restart Metro. Nothing else in your app changes.
This page is for developers using the plugins and for anyone adding one. The decision behind
it is [0008](decisions/0008-state-plugins.md); the plan, with what changed along the way, is
[STATE-PLUGINS-PLAN.md](STATE-PLUGINS-PLAN.md).

| Plugin                                                          | Tool in the sidebar | Shows                                                         |
| --------------------------------------------------------------- | ------------------- | ------------------------------------------------------------- |
| [`@bkbdev/plugin-renders`](../packages/plugins/renders)         | Re-renders          | Committed renders per component and what caused them          |
| [`@bkbdev/plugin-zustand`](../packages/plugins/zustand)         | Zustand             | Every store update, the action behind it and the values moved |
| [`@bkbdev/plugin-react-query`](../packages/plugins/react-query) | React Query         | The query cache now, a timeline, and Refetch and Invalidate   |
| [`@bkbdev/plugin-sqlite`](../packages/plugins/sqlite)           | SQLite              | The app's databases and their rows, and every statement       |

## Turn one on

1. `pnpm add -D @bkbdev/plugin-zustand` (or the package of the plugin you want).
2. List it in `babel.config.js`:

   ```js
   plugins: [['@bkbdev/core/babel', { bkbPlugins: ['@bkbdev/plugin-zustand'] }]],
   ```

3. Restart Metro and reload the app. BKB clears Metro's cache for its own Metro; Setup has a
   Restart Metro button.

The sidebar marks a plugin from what the running app reports: a check when it is on, "Setup"
when an app is connected and does not report it, nothing while no app is connected. Clicking a
plugin that needs setup opens these steps with the exact snippets.

## How the code gets in

`@bkbdev/core/babel` runs only for a Metro development bundle. Release builds, Jest and other
tools get nothing: no wrapper, no token, no plugin code.

- **Zustand.** Your `create(...)` and `createStore(...)` calls in project files are wrapped:
  `const useCartStore = create(...)` becomes `trackStore(create(...), { variable, file, line })`.
  Aliases, the zustand 3 default import, `zustand/vanilla`, curried calls (`create()(...)`) and
  `export default` all work. Middleware (`persist`, `immer`, `devtools`) keeps working because
  the wrapper watches the finished store.
- **React Query.** Your `new QueryClient(...)` calls are wrapped the same way, for
  `@tanstack/react-query`, `@tanstack/query-core` and `react-query`.
- **Not seen.** Stores or clients created inside a library, through a namespace import
  (`Z.create`) or in `node_modules`. Call `trackStore(store)` or `trackQueryClient(client)`
  yourself for those; both come from the plugin package.

- **SQLite.** The plugin declares the SQLite libraries it knows under `bkb.sqlite`
  (`expo-sqlite` 14 and later, `@op-engineering/op-sqlite` 9 and later,
  `react-native-sqlite-storage` 5 and later). The Babel plugin finds each installed one from the
  project root and hands it to the plugin, which patches it: expo-sqlite's `SQLiteDatabase` and
  `SQLiteStatement` prototypes, react-native-sqlite-storage's `lib/sqlite.core.js`. op-sqlite's
  `open` cannot be replaced on the module (Metro turns its re-export into a fixed getter), so your
  `open(...)` and `openAsync(...)` calls are wrapped like Zustand's `create`; for an `open` inside
  a library or through a namespace import, call `trackOpSqlite(db)` yourself.

Each plugin package declares its wrapping rules in its own `package.json` under `bkb.wrap`; the
Babel plugin reads them from the project root, so the pnpm layout works.

## What you see

**Zustand.** One row per update, oldest first, following the newest while you stay at the end.
A row says the store (`useCartStore` is shown as `cart`), the action (the state key that holds
the function, `actions.reset` for a nested one, `setState` for an update from outside any
action) and the change in a line: `count 2 → 3`, `items[0] added`. Identical updates in a row
fold into one row with `×3`. The detail shows the changed paths as before and after, with
Added, Removed or Changed in words. "State now" reads what the store holds at this moment from
the app (data only, without its actions, credentials hidden); it is not the state at that update.
The detail shows the store, the time and where the store is created (Created in); Jump to code opens that line. Search by store, action or path;
filter by store; Clear history removes the plugin's history for the selected app. There is
no Pause: the plugins are not verbose enough to need it.

An update made while an `async` action is still running is labelled with that action, and the
detail says it may come from elsewhere: after an `await` nothing says who made the call.

**React Query.** Queries lists the cache as it is now: key as written in code
(`['todos', { page: 2 }]`), status in words (Fetching, Paused, Error, Inactive, Idle, Stale,
Fresh), observers and last update. Timeline lists fetches with their duration, failures with the
error, invalidations, removals, mutations with their variables, the window regaining focus and
the network returning (the moments React Query refetches on), and every request you make from
BKB. The detail of a query has Refetch, Invalidate, its data as a folding tree, its recent
events; Created in names the line where the query client is created and Jump to code opens it (where a
query is used is not captured). Clear history asks the app to send the cache again, so the
Queries view stays complete.

**Refetch and Invalidate** act on exactly one query of one client. They are the only actions in
the plugins, and the app checks them again before it acts:

| Action     | Refused when                                                                                                                                                                                                             |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Refetch    | the app is disconnected, the query has no `queryFn` (React Query would leave it in the error state), every component using it has it disabled (React Query 3 would run it, 4 and 5 would not), or it is already fetching |
| Invalidate | the app is disconnected                                                                                                                                                                                                  |

Refetch is sent with `cancelRefetch: false`, so a second click never restarts a running fetch.
Invalidating a query nothing uses only marks it stale; the sentence under the buttons says so.

**SQLite.** Tables lists every database the app has open, read through the app's own connection
(so SQLCipher and in-memory databases work), and every SQLite file BKB finds in the app's sandbox
for a library without an adapter (Android debug builds through `run-as` under `files`,
`databases` and `no_backup`; the iOS Simulator's data container), read from a copy the agent
makes with its `-wal` and `-shm` and never writes. A file named like a database without the
SQLite header is listed as not readable. Rows come 100 at a time. Reads through the app run only
statements the plugin builds (`sqlite_master`, `PRAGMA table_info`, `PRAGMA index_list`,
`count(*)`, a paged `SELECT *`), share the app's connection (they can wait behind it and see an
open transaction's rows) and are cut to one frame with a next offset; a table list that does not
fit says so. A write the app makes refreshes the open table, and a changed file is copied again
(polled once per second on Android, watched on the Simulator) while the tool is open. Copies are
deleted on Clear, when the app disconnects and when BKB quits. Query log shows every statement an
adapter saw; for a library without an adapter it says so, and Tables still reads its files. See
[SQLITE-PLAN.md](SQLITE-PLAN.md).

## What is hidden, and what is bounded

- Values are shown as the app holds them, credential-like keys included (decision 0009);
  only the bounds below apply.
- Values are previews: 256 characters per value in an update, bounded depth and width, and a
  query's data is cut to what fits one frame, with a note when parts were left out.
- An update carries at most twelve changed paths; the rest are counted ("+4 more"). The limit
  comes from the serializer, which keeps 200 nodes per payload.
- History is in memory, bounded and shared with Console's budget; Clear removes it. Nothing is
  saved across restarts and there is no export.
- Neither tool writes into your app, except Refetch and Invalidate above. No state editing, no
  time travel, no resetting or removing queries.

## Verified

| What                                                                                                                                                                                                                                      | Evidence                                                                                                                                                                 |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| zustand 3.7.2, 4.5.7 and 5.1.0 with `immer` and `persist`                                                                                                                                                                                 | unit tests through `zustand/vanilla`                                                                                                                                     |
| react-query 3.39.3, query-core 4.44.0 and 5.108.4                                                                                                                                                                                         | unit tests for tracking, rows, transitions and the actions with their guards                                                                                             |
| SDK to agent over a real socket                                                                                                                                                                                                           | `tests/state-stores-session.test.ts`, `tests/query-cache-session.test.ts`, `tests/plugin-control-session.test.ts`                                                        |
| Wrapping through the real Babel plugin, dev and release                                                                                                                                                                                   | `pnpm test:wrap-babel`, and a packed install in a consumer project                                                                                                       |
| On a device: Expo 58, Hermes, Fabric, zustand 5 and react-query 5, through a real agent (reload, a store's current state and a client's source location included). A burst of 2000 updates cost about 0.18 ms each in a development build | `BKB_ANDROID_SERIAL=... pnpm test:plugins-native`                                                                                                                        |
| On a device: React Native 0.62.3, JavaScriptCore, React 16.11, react-query 3.39.3, through a real agent (queries, a mutation, read-data, Refetch, Invalidate, a reload)                                                                   | `BKB_ANDROID_SERIAL=... pnpm test:plugins-native rn-062 react-query`                                                                                                     |
| On a device: React Native 0.70.15, Hermes, zustand 4.5.7 (a store, its updates, read-state, a reload, a burst of 2000 updates)                                                                                                            | `BKB_ANDROID_SERIAL=... pnpm test:plugins-native rn-070 zustand`                                                                                                         |
| The pnpm layout: wrapping works through a symlinked `.pnpm` store, a library file in it is left alone, and the registration names the plugin's real entry                                                                                 | `pnpm test:wrap-babel`                                                                                                                                                   |
| Several query clients in one app, and updates the app dropped before BKB received them, in the real Electron app                                                                                                                          | the two desktop smokes: a Client filter and column appear with a second client, each with its own data; a note says how many updates were dropped                        |
| The desktop tools in the real Electron app, light and dark                                                                                                                                                                                | `pnpm test:zustand-desktop`, `pnpm test:react-query-desktop`: rendered contrast, no text under 14 px, every control clicked, the editor opened through a stand-in editor |

**Not verified.** react-query 4 on RN 0.70 on a device, iOS, and the tools at narrow widths and
with the device panel open.
`pnpm test:sdk` fails on a clean tree because `resolveConnection` reads `options.config` even
when the SDK is disabled; that predates the plugins.

## Adding a plugin

A plugin has three parts and each has one owner.

1. **The package** (`packages/plugins/<name>`). `package.json` declares `bkb.wrap` rules
   (`tracker`, `from`, `imports`, `form: call | new`). The default export is a `BkbPlugin`
   whose `extend()` returns `pluginProviders: [provider]`.
2. **The provider.** `{ capability, instanceId, subscribe(listener), handleCommand? }`. Events
   the plugin publishes through `createEventHub` (from `@bkbdev/core/plugin`, which also holds
   early events until BKB listens) are sent by the logger on the plugin's reserved channel.
   `handleCommand` is optional: it answers requests from the desktop with a result that fits
   one frame, and whatever it throws is reported as a refusal. It may return a promise; a
   rejection is reported as a refusal too.
3. **The protocol and the desktop.** Add the capability and channel to `plugin-channels.ts`,
   the capability name to `identity.ts` and `native.ts`, a payload schema in
   `diagnostics/` registered in `plugin-payloads.ts` (the agent drops payloads that do not
   match), a label in `RuntimeCapabilities.tsx`, a row in `plugins.ts`, the view in
   `WorkspaceChrome.tsx` and the tool itself. Console, Console Clear and Console Pause skip a
   plugin channel by themselves because they ask `isPluginChannel`.

Requests use the control channel: the agent's `PluginControl` sends a command to one exact
runtime (workspace, target and runtime id must all match), waits five seconds, allows eight
pending requests per runtime and rejects them if the app disconnects. Add the command to
`plugin-control.ts`.

Keep the standards in [ENGINEERING.md](ENGINEERING.md): functions of at most 80 lines, one
owner for shared rules, and a shared piece ships with its first consumer.
