# SDK spike results (BKB-119)

Date: 2026-11-23. Part of `docs/WORKBENCH-AND-SDK-PLAN.md` section 17. The experiments
ran against the fixtures' own bundlers with a throw-away Babel plugin that rewrites a
stand-in `@bkb/spike-register` module in `node_modules`, using a temporary
`bkb.config.json`, entry file and `babel.config.js` edit. Every temporary file was removed
afterwards and no fixture change was kept.

## Verified

| Spike                                                                  | RN 0.62 (Metro 0.58, Node 14)                                | Expo 58 (RN 0.88, `export:embed`)                                    |
| ---------------------------------------------------------------------- | ------------------------------------------------------------ | -------------------------------------------------------------------- |
| Caller Babel receives                                                  | `{name:'metro', platform}`; no dev flag                      | `{name:'metro', bundler:'metro', isDev, engine, …}`; `isDev` present |
| Environment in a dev bundle                                            | `NODE_ENV` and `BABEL_ENV` are `development`                 | `development`                                                        |
| Environment in `--dev false`                                           | `production` (the RN CLI sets it)                            | `production`, `isDev: false`                                         |
| Project Babel config reaches a `node_modules` module                   | yes                                                          | yes                                                                  |
| `require` of the config file by absolute path                          | bundled; an edit is picked up without a cache reset          | bundled; an edit is picked up without a cache reset                  |
| Plugin list changed in `babel.config.js`                               | **not** picked up without `--reset-cache`; picked up with it | picked up without a reset                                            |
| Release bundle                                                         | no token, no plugin code                                     | no token, no plugin code                                             |
| Plugin resolved from the project root (`require.resolve` with `paths`) | worked (stand-in packages in the fixture's `node_modules`)   | worked                                                               |

Also verified:

- Without `bkb.config.json` the plugin injects `config: null` and the bundle still builds.
  When the file appears later, the cached module stays stale until a cache reset
  (RN 0.62 run). This is the behavior section 11 of the plan describes.
- Under Jest (`caller.name === 'babel-jest'`, `NODE_ENV=test`) the plugin emits an empty
  module and changes nothing else.
- A Babel plugin must call `api.caller` and `api.env` at initialization, not inside a
  visitor ("Cannot change caching after evaluation has completed"), and `api.caller`
  callbacks must return primitives.

## Consequences for the design

1. **Dev detection.** Use `caller.name === 'metro'` together with `caller.isDev` when it is
   a boolean, otherwise `api.env() === 'development'`. Checking only for `production`
   would have activated the plugin under Jest.
2. **Cache reset.** Required on RN CLI projects when the plugin list changes or the config
   file first appears; BKB's automatic `--reset-cache` (BKB-125) covers a BKB-run Metro.
   Expo picks up list changes by itself.
3. **Go for BKB-121.** The `require`-of-config design, dev-only behavior, release safety
   and Jest safety all held on both fixtures tested.

## Not yet run (carried into the tasks that need them)

- RN 0.70: not bundled here because the owner's own Metro and pairing use that fixture;
  its transformer passes `{name:'metro', bundler:'metro', platform}` (read from
  `metro-react-native-babel-transformer`), so the 0.62 rule applies. Run it with
  BKB-121's acceptance checks.
- Spike 4 (AsyncStorage and `expo-image` detection), 5 (asset registry import path),
  6 (inspector wrapper composition), 7 (console and network overhead): first step of
  BKB-123.
- Spike 8 (Android library build types, autolinking of `devDependencies`, OkHttp and
  Fresco), 10 (recognizing networking-module requests): first step of BKB-124.
- Spike 9 (Expo Router entry) and 11 (console lines forwarded to Metro): first step of
  BKB-121 and BKB-123.

# State plugin spikes (BKB-136)

SQLite was taken out of the state plugin plan on 2026-11-25. Its rows below are kept as
evidence for a future decision; nothing in the repository depends on them.

Date: 2026-11-25. Part of `docs/STATE-PLUGINS-PLAN.md` section 9. These ran in Node, outside
the repository: a throw-away Babel transform against `@babel/core` from the Expo fixture, the
published library packages unpacked into separate scratch directories (expo-sqlite 58.0.18,
op-sqlite 19.0.6) and the logic of React Query and Zustand driven directly. No fixture, bundle
or device was involved, so everything below is evidence about library behaviour and about the
transform, not about the apps.

## Verified

| Spike                                 | Result                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Call-site wrapping (Babel)         | Wrapping `create(...)`, `createStore(...)` and `new QueryClient(...)` in project files works for the curried form `create()(...)`, the zustand 3 default import, aliased imports, `zustand/vanilla`, `export default`, calls inside functions and `useState(() => new QueryClient())`. A same-named function from another module is left alone. No library import is rewritten.               |
| 2. Zustand action labels              | Wrapping function-valued keys before subscribing labels every `set` correctly on zustand 3.7.2, 4.5.7 and 5.1.0, with `immer` and `persist`: sync actions, immer drafts, async actions (`loadLater (async)`) and one level of nesting (`actions.reset`). A `setState` from outside an action is `setState`.                                                                                   |
| 4. React Query Refetch and Invalidate | Measured on query-core 5.108.4, 4.44.0 and react-query 3.39.3 with `exact: true`. See the table below.                                                                                                                                                                                                                                                                                        |
| 5. expo-sqlite 58.0.18 API surface    | `SQLiteDatabase` is exported as a class. Statements go through `execAsync`, `runAsync`, `getFirstAsync`, `getEachAsync`, `getAllAsync`, `prepareAsync` (then the statement's own execute) and the `*Sync` twins; transactions through `withTransactionAsync`, `withExclusiveTransactionAsync(txn)` and `withTransactionSync`. `SQLiteProvider` opens its database through an internal import. |
| 6. op-sqlite 19.0.6 shape (read only) | JSI install through `NativeModules.OPSQLite.install()`; `open()` returns a plain object with `execute`, `executeSync`, `executeBatch`, `executeRaw`, `prepareStatement` and `transaction(fn(tx))`. Peer dependency on `react-native` is `*`; its own development version is 0.87. Whether it builds on RN 0.70 is **not** known from the package.                                             |

### Refetch and Invalidate, `exact: true`

| Case                                              | v5                                     | v4                                  | v3                            |
| ------------------------------------------------- | -------------------------------------- | ----------------------------------- | ----------------------------- |
| Refetch, active observer                          | refetches                              | refetches                           | refetches                     |
| Refetch, inactive query that has a `queryFn`      | refetches                              | refetches                           | refetches                     |
| Refetch, observer with `enabled: false`           | **nothing happens**                    | **nothing happens**                 | **refetches anyway**          |
| Refetch, data set with `setQueryData`, no queryFn | **status becomes `error`**, invalid    | **status becomes `error`**, logs it | **status becomes `error`**    |
| Invalidate, active observer                       | marks stale, refetches                 | marks stale, refetches              | marks stale, refetches        |
| Invalidate, inactive or disabled query            | marks stale, no fetch                  | marks stale, no fetch               | marks stale, no fetch         |
| Two overlapping refetches, default options        | `queryFn` runs twice (first cancelled) | `queryFn` runs twice                | once                          |
| Same, with `cancelRefetch: false`                 | once                                   | once                                | once                          |
| `fetchStatus` field                               | present                                | present                             | absent (`isFetching` instead) |

## Consequences for the design

1. **Wrap call sites; do not redirect imports** for Zustand and React Query. The transform
   needs one helper identifier per rule. The first prototype shared one identifier between two
   rules, so a file using both libraries called the wrong tracker; the real plugin must keep
   them apart. A factory function that creates several stores cannot name them from a
   variable, so the fallback label includes file and line (`cart-store.ts:18`).
2. **SQLite is patched at run time, not through the Babel redirect.** Patching the
   `SQLiteDatabase` prototype (found through the library entry the Babel plugin resolves from
   the project root, as it does for AsyncStorage) also covers databases opened by
   `SQLiteProvider` and databases held by ORMs. `bkb.redirects` is replaced by two smaller
   things: a plugin may declare call-site rules, and the Babel plugin passes the resolved
   entries of installed libraries to `start`.
3. **Refetch is destructive when a query has no `queryFn`** (a query filled with
   `setQueryData`): it ends in `error`. The app side must therefore check before acting, and
   the desktop must show the button disabled with the reason. The plugin reports a
   `refetchable` flag per query: a usable `queryFn` (the query's own, or the client's default,
   and not `skipToken`) and no observers that are all disabled.
4. **Disabled queries are refused in every version.** v3 would refetch them while v4 and v5
   do nothing, so BKB applies one rule: Refetch is unavailable for them, Invalidate stays
   available and its result text says "marked stale, not refetched".
5. **Always send `cancelRefetch: false`.** A second click while a fetch runs must not cancel
   and restart it. The button is also disabled while the query is fetching.
6. The adapter derives "fetching" from `fetchStatus` (v4, v5) or `isFetching` (v3). Invalidate
   reports whether a fetch actually started, so the timeline row and the result sentence are
   accurate (`Invalidated from BKB`, then a fetch row only when one occurred).
7. **Async Zustand actions are labelled for their whole duration.** An unrelated `setState`
   made while an async action is still pending is labelled with that action. The detail pane
   says so for rows labelled `(async)`; the row never claims certainty it does not have.
8. Transactions: `withExclusiveTransactionAsync` hands the callback its own transaction
   object, so its statements group exactly. `withTransactionAsync` and `withTransactionSync`
   run on the shared connection, so concurrent statements can fall inside the same window; those
   groups are labelled "may include other statements".

## Not yet run

- Spike 3 (React Query call sites from the first observer subscription on Hermes) and spike 7
  (diff overhead on a store that updates every frame): need a running app.
- Spike 1 inside Metro: pnpm's isolated layout, an Expo Router entry and cache invalidation
  when the listed plugins change. The transform itself is proven; the bundler integration is
  BKB-137's first step.
- React Query v3 on RN 0.62 (JavaScriptCore): the behaviour table above is core logic only.
