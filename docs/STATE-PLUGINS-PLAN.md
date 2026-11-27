# Zustand and React Query plugins plan

Status: **owner-approved on 2026-11-24, revision 2, implemented** ([decision 0008](decisions/0008-state-plugins.md)).
The tasks are BKB-136 through BKB-141 in `TODO.md`; where the result differs from this plan, the
last section of the decision says how. The developer guide is [PLUGINS.md](PLUGINS.md). It replaces
D20 of `docs/WORKBENCH-AND-SDK-PLAN.md` ("ideas for later"). **SQLite was part of this plan
and was taken out on 2026-11-25 (owner); section 5 says what was kept.**

How to read it: section 1 lists the decisions and the owner's answers.
Section 2 sets the presentation principles shared by all three tools. Sections 3–5 describe
each plugin (what it captures, how it attaches, what the tool looks like). Sections 6–8 cover
the shared SDK, protocol and desktop pieces. Sections 9–12 are spikes, phases, verification
and scope limits.

## 1. Proposed decisions and open questions

### Decisions

| #   | Proposal                                                                                                                                                                                                                                                          |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1  | Two packages: `@bkbdev/plugin-zustand` and `@bkbdev/plugin-react-query`, under `packages/plugins/<name>`, enabled only by listing them in `bkbPlugins` (D13 of the workbench plan).                                                                               |
| P2  | Each plugin has its own tool in the Plugins sidebar group, next to Re-renders, with the same three-state marker and setup page.                                                                                                                                   |
| P3  | Their events do **not** go to Console. Console stays the home of the generic SDK log/table/span API, which is unchanged. Each plugin has a typed provider protocol, like Re-renders.                                                                              |
| P4  | No developer code beyond the two-touch setup and the `bkbPlugins` entry. The Babel plugin wraps the library's factory calls in project files with a tracker (no import is rewritten), or the plugin patches the library at run time, in development bundles only. |
| P5  | Read-only, with one exception: React Query offers **Refetch** and **Invalidate** for a query (owner, 2026-11-24). No state editing, time travel, reset, `setQueryData` or mutation retry from BKB.                                                                |
| P6  | Names come from the code: a store is named after its variable (`useCartStore` → `cart`), an action after the state key that holds it (`addItem`), a query client after its variable.                                                                              |
| P7  | Every row leads with what changed, not with a full snapshot. Full values are read on demand when the developer opens the detail, like Storage reads values on demand.                                                                                             |
| P8  | History is bounded and in memory with Clear, as for every other tool. No persistence across restarts, no export (AGENTS.md).                                                                                                                                      |
| P9  | Durations are shown as measured facts (fetch time), exactly like Network. No profiler, no flame chart, no "slow query" analysis (profiling is out of scope).                                                                                                      |
| P10 | Order of delivery: Zustand, then React Query. Zustand is the smallest surface and builds the shared value-diff primitive React Query and Re-renders reuse.                                                                                                        |

### Owner answers (2026-11-24)

| #   | Question                                                        | Answer                                                                              |
| --- | --------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Q1  | Any write actions?                                              | Read-only, except Refetch and Invalidate in React Query. No state editing anywhere. |
| Q4  | Add `zustand` and `@tanstack/react-query` to existing fixtures? | Yes, inside the three approved fixtures only. No new fixture projects.              |

## 2. Presentation principles (all three tools)

The goal is that a developer understands an event from its row alone, and only opens the
detail to confirm or dig in. These principles follow DESIGN.md (Graphite, 14 px minimum,
Geist Mono for data, pink only for inspection) and apply to all three tools.

1. **Lead with the change.** A row says what happened in the developer's words:
   `cart · addItem · items +1, total 12 → 15`, not `setState({…})`.
2. **Use the names in the code.** Store, action and query key appear as they are
   written in the source, in Geist Mono. BKB never invents labels like "Store #2".
3. **One row, one line, 36 px.** Same Log row recipe as Console. Long values truncate with
   the full value in the detail and as accessible text.
4. **Status is a word plus a tone.** `Fetching`, `Stale`, `Error`, `Rolled back` are spelled
   out with the semantic text colours; colour is never the only signal. No status dots.
5. **Jump to code everywhere.** Every row that has a call site gets the same Jump to code
   action as Console (BKB-132): the `set` call and the `useQuery` call.
6. **Quiet by default.** Bursts of identical events collapse into one row with a count
   (Console's rule). Unchanged keys are never listed. Filters are one search field plus at
   most two selects.
7. **Copy as code.** Copy produces something the developer can paste and use: state as
   JSON and a query key as a JavaScript array. Copy is disabled for redacted or truncated values, as in Storage.
8. **Same layout in all three.** ToolHeader, a list on the left, the shared detail pane on
   the right (InspectionPane rules: split, Back or accordion in narrow panes). A developer
   who knows one tool knows the other two.
9. **Honest about gaps.** Truncated, redacted, dropped or not-reported values say so in the
   row or detail ("12 updates dropped", "value withheld: contains a token"), never silently.

### Shared visual pieces

| Piece            | Use                                                                                                     | Owner                                  |
| ---------------- | ------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| ValueDiff        | Changed paths as rows: path, before, after. Added and removed paths labelled with words, not only tone. | New primitive, first consumer Zustand. |
| ValueTree        | Collapsible JSON-like tree for state and query data. Keys in secondary text, values mono.               | New primitive, first consumer Zustand. |
| Log row          | 36 px timeline row with time, name, summary.                                                            | Existing Console row recipe, reused.   |
| StatusBadge      | `Fresh`, `Stale`, `Fetching`, `Error`,                                                                  | Existing primitive.                    |
| DataTable        | React Query cache list.                                                                                 | Existing primitive.                    |
| SegmentedControl | React Query: Queries                                                                                    | Timeline.                              | Existing primitive. |

RenderDetail's "Before / after" list is migrated to ValueDiff in the same change that
introduces it, so there is one diff recipe in the app (DRY rule in AGENTS.md).

## 3. Zustand

### What it captures

- Every state change of every store created through `create` or `createStore`, with:
  the store name, the action name when known, the changed paths with before/after previews,
  the call site, and a timestamp.
- The current state of a store, read on demand when the developer opens it.
- Supported versions: zustand 3, 4 and 5 (default export in 3, named `create` in 4 and 5,
  `zustand/vanilla` `createStore`). Middleware (`persist`, `immer`, `devtools`,
  `subscribeWithSelector`) keeps working because the wrapper observes the finished store.

### How it attaches

- The Babel plugin, when `@bkbdev/plugin-zustand` is listed, wraps the call that creates the
  store in project files (never in `node_modules`): `const useCartStore = create()(...)`
  becomes `trackStore(create()(...), { name: 'cart', file, line })`. It recognises `create`
  and `createStore` through the import binding, so aliases, the zustand 3 default import,
  `zustand/vanilla`, curried calls and `export default` all work (spike 1). The library
  import itself is untouched.
- `trackStore` is handed the finished store, so middleware keeps working. It then:
  - subscribes (`subscribe(state, previous)`), which gives every change regardless of
    middleware;
  - wraps the function-valued keys of the state, one level of nesting included
    (`actions.reset`), **before** subscribing, so a `set` that happens inside `addItem` is
    labelled `addItem`. A `setState` from outside an action is labelled `setState`.
    Verified on zustand 3, 4 and 5 with `immer` and `persist`.
  - labels an async action `addItem (async)` for as long as it is pending. A `setState`
    from elsewhere in that window gets the same label, so the detail pane says "set while
    addItem was running; it may come from elsewhere" for these rows.
- A store created inside a factory function has no variable to name it; its label is
  `file:line`.
- Diffing is shallow-to-depth-3 on plain objects and arrays, bounded (section 6). Deeper or
  larger changes report the top changed path and "more changes omitted".
- Explicit fallback for stores the Babel rewrite cannot see (created in a library, or
  through a re-export): `trackStore(store, { name })` from `@bkbdev/plugin-zustand`.

### Tool layout

```
┌ Zustand ────────────────────────────────────────────────────────────────────────────────────────┐
│ [ Search actions or paths   ]  [ All stores ▾ ]                                       [ Clear ] │
├──────────────────────────────────────────────────────────────┬──────────────────────────────────┤
│ 12:04:31.218  cart     addItem   items +1, total 12 → 15     │ cart · addItem                   │
│ 12:04:31.540  cart     addItem   items +1, total 15 → 21     │ cart-store.ts:18   Jump to code  │
│ 12:04:33.002  session  setToken  token (withheld)            │                                  │
│ 12:04:35.871  filters  setQuery  query "sh" → "sho"   ×4     │ Changes                          │
│ 12:04:36.010  cart     setState  coupon null → "NOV10"       │  items[2]  added   {id: 81, …}   │
│                                                              │  total     12 → 15               │
│                                                              │                                  │
│                                                              │ State after          Copy JSON   │
│                                                              │  ▸ items   Array(3)              │
│                                                              │    total   15                    │
│                                                              │    coupon  null                  │
└──────────────────────────────────────────────────────────────┴──────────────────────────────────┘
```

- Row columns: time with milliseconds, store, action, change summary. The summary lists at
  most three changed paths: `+1` for array growth, `a → b` for scalar changes, `added` and
  `removed` in words, `(withheld)` for redacted values.
- `×4` is Console's repeat grouping: same store, same action, same changed paths in a burst.
- The store select lists every store the app reported, with a count. Choosing one also
  offers **Current state** at the top of the list, which reads the store on demand.
- Detail: header with store, action, Jump to code; ValueDiff for the change; ValueTree for
  the state after the change (read on demand, bounded).
- Empty state: "No store updates yet. Interact with the app to see them here." Plugin not
  reported: the existing setup page pattern with the Zustand steps.

## 4. React Query

### What it captures

- The query cache as it is now: each query's key, status, fetch status, observer count,
  last update time, fetch count, `staleTime`/`gcTime` of its observers, data and error
  previews.
- A timeline of cache events: fetch started, succeeded, failed, retried, invalidated,
  removed (garbage-collected), and mutations (started, succeeded, failed, with variables).
- Window focus and online/offline changes from `focusManager` and `onlineManager`, as their
  own timeline rows. BKB does not guess why a refetch happened; it shows the focus or
  reconnect row right above the fetch so the developer sees the order.
- Supported versions: `@tanstack/react-query` 4 and 5, and `react-query` 3. Verified ranges
  are recorded per fixture (section 11), not assumed.

### How it attaches

- The Babel plugin, when `@bkbdev/plugin-react-query` is listed, wraps `new QueryClient(...)`
  in development bundles: `const queryClient = new QueryClient()` becomes
  `trackQueryClient(new QueryClient(), { name: 'queryClient', source })`.
- The wrapper subscribes to `getQueryCache().subscribe`, `getMutationCache().subscribe`,
  `focusManager.subscribe` and `onlineManager.subscribe`. The only calls it makes into the
  client are the two actions below, and only when the developer asks from BKB. It never
  calls `setQueryData`, `resetQueries`, `removeQueries` or `fetchQuery` on its own.
- Call sites: each `useQuery`/`useMutation` call site is captured from the observer's first
  subscription stack (the `bkb.stack` mechanism of BKB-132), so Jump to code opens the
  component that uses the query. Several components using one key list several call sites.
- Explicit fallback: `trackQueryClient(queryClient)` from `@bkbdev/plugin-react-query`.

### Tool layout

Two views in one tool, switched by a SegmentedControl in the ToolHeader.

**Queries** (default): the cache now.

```
┌ React Query ─────────────────────────── [ Queries | Timeline ] ──────────────────┐
│ [ Search query keys            ]  [ All statuses ▾ ]                  [ Clear ]  │
├──────────────────────────────────────────────┬───────────────────────────────────┤
│ Key                         Status    Obs  Updated   │ ['todos', { page: 2 }]        │
│ ['todos', { page: 2 }]      Fetching   2   3 s ago   │ Fetching · 2 observers        │
│ ['todos', { page: 1 }]      Stale      0   41 s ago  │ TodoList.tsx:22  Jump to code │
│ ['user', 'me']              Fresh      3   2 s ago   │ staleTime 30 s · gcTime 5 min │
│ ['orders', 881]             Error      1   9 s ago   │                               │
│                                              │ Data           [Copy JSON]    │
│                                              │  ▸ items  Array(20)           │
│                                              │    nextPage  3                │
│                                              │                               │
│                                              │ Recent events                 │
│                                              │  12:05:02.110  Fetch started  │
│                                              │  12:05:01.904  Window focused │
└──────────────────────────────────────────────┴───────────────────────────────────┘
```

- The key is printed as JavaScript (`['todos', { page: 2 }]`), the way it is written in
  code, so search and Copy match the source.
- Status words: `Fresh`, `Stale`, `Fetching`, `Paused` (offline), `Error`, `Inactive` (no
  observers). `Fetching` and `Error` use the info and danger text tones; the others stay
  neutral. No animation on `Fetching`.
- Detail: key, status line, call sites with Jump to code, observer options, Data or Error
  in a ValueTree (read on demand), and the last ten timeline events for this key.

### Refetch and Invalidate

The only write actions in the three tools (P5). They sit in the detail header of a query,
as secondary buttons next to Jump to code; the view has no primary button.

| Action     | What the app does                                                                 | When it is disabled (tooltip says why)                                           |
| ---------- | --------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Refetch    | `refetchQueries({ queryKey, exact: true }, { cancelRefetch: false })`             | App disconnected; no usable `queryFn`; every observer disabled; already fetching |
| Invalidate | `invalidateQueries({ queryKey, exact: true })`; active queries refetch themselves | App disconnected                                                                 |

Why the Refetch rules are strict (spike 4, measured on v3, v4 and v5): refetching a query
that only has data from `setQueryData` ends in the `error` state, so it must be refused, not
attempted. A disabled query is ignored by v4 and v5 but refetched by v3, so BKB refuses it
in every version. Two overlapping refetches cancel and restart the first by default, so BKB
sends `cancelRefetch: false` and disables the button while the query is fetching. The plugin
reports a `refetchable` flag per query, and the app checks it again before acting.

- Both act on exactly one key (`exact: true`); there is no "refetch all" and no partial-key
  matching, so one click never touches queries the developer did not select.
- The request is routed to the app runtime that reported the query, by verified target
  identity, never to "whichever app is connected". A query from a disconnected runtime keeps
  its detail readable but both buttons are disabled.
- The button shows a loading icon in its icon slot until the app answers (5-second
  deadline), then returns. The result appears where it belongs: the timeline gets a
  `Refetch requested from BKB` or `Invalidated from BKB` row, followed by the normal fetch
  rows. A refused or timed-out request shows one sentence under the header.
- Invalidate on an inactive or disabled query only marks it stale; nothing is fetched. The
  result sentence says so ("Marked stale. It refetches when something uses it."), based on
  whether the app reports that a fetch actually started.
- Mutations have no actions: no retry, no reset.

**Timeline**: every cache and mutation event in order.

```
│ 12:05:01.904  focus     Window focused                                          │
│ 12:05:02.110  query     ['todos', { page: 2 }]   Fetch started                  │
│ 12:05:02.388  query     ['todos', { page: 2 }]   Succeeded   278 ms             │
│ 12:05:04.020  mutation  addTodo   { title: "Buy milk" }   Started               │
│ 12:05:04.301  mutation  addTodo                           Failed   281 ms        │
│ 12:05:04.302  query     ['todos']                Invalidated                    │
```

- Mutations are named by their `mutationKey`, else by the call site's function name, else
  `mutation`. Failed rows use Console's error tint and the word `Failed`.
- Selecting a query row in Timeline opens the same detail as in Queries.

## 5. SQLite (taken out of this plan)

Removed by the owner on 2026-11-25. No SQLite package, tool, protocol module, capability or
task remains here, and nothing was implemented. What the spikes learned is kept in
`docs/SDK-SPIKE-RESULTS.md` for whoever picks it up again:

- A statement log (SQL, parameters, duration, errors, transactions, Jump to code) needs a hook
  in the driver. For `expo-sqlite`, patching the `SQLiteDatabase` prototype at run time covers
  every database; redirecting imports would miss `SQLiteProvider`.
- A table browser can read the database file instead of depending on a library: pull the file
  with its `-wal` and `-shm` files (Android debug builds through `adb run-as`, iOS Simulator
  from the host filesystem), open a copy read-only with `node:sqlite`. It shows contents, never
  the history of queries, and cannot read encrypted databases.

Reopening either needs a new decision.

## 6. Shared SDK pieces

### Plugin entry

Revised on 2026-11-25 after mapping how Re-renders reaches the desktop (the earlier draft
proposed a generic `BkbPlugin.start` with `send` and `onRequest`). Events and requests are
separate problems, and only events are needed first.

**Events.** A plugin's `extend()` returns `LoggerExtras.pluginProviders`: a list of providers,
each `{ capability, instanceId, subscribe(listener) }`. The logger creates the provider's
reserved channel (`bkb.state-stores`, later `bkb.query-cache`; the names live in one protocol
constant, like `RENDERS_CHANNEL`), logs every event on it through the normal bounded transport,
and adds the provider to the hello message so the agent can report the capability. No new
transport exists for events. The agent validates each payload per channel before storing it,
and three places keep these channels out of Console: the Console filter, Console Clear and
Console Pause (`LogTools.tsx`, `event-scope.ts`, `capture-layer.ts`).

Limits that shape the design, found in the transport: the serializer keeps at most 200 nodes
and five levels per payload, so one update carries at most twelve changed paths (twenty would
be cut silently, and the agent would then drop the invalid payload); all channels share one
event buffer with no per-channel quota, so a store that updates every frame can evict Console
logs, which is why the plugin coalesces bursts and reports what it dropped.

**Requests and replies** (current store state, query data, Refetch and Invalidate) do not exist
in the event path. They arrive with React Query, their first consumer (BKB-140): a control
channel with a registry in the agent, identity-checked routing to one runtime, a five second
deadline and bounded replies, modelled on Storage.

### Babel changes

`@bkbdev/core/babel` learns two small things, replacing the import redirect of the first draft:

1. A listed plugin package may declare call-site rules in its `package.json` under
   `bkb.wrap` (library sources, imported names, `call` or `new`, tracker function). The Babel
   plugin wraps matching expressions in project files, never in `node_modules` and never
   inside the plugin itself, with the variable name, file and line. Each rule keeps its own
   helper identifier, so a file that uses two libraries calls the right tracker.
2. It resolves the installed libraries a listed plugin names (`bkb.libraries`) from the
   project root and hands their entries to `start`, the same mechanism as AsyncStorage today.
   Zustand and React Query do not need it, so it is built only when a plugin first needs it.

Release builds, Jest and other tools are untouched, as today.

### Bounds and privacy

| Boundary                     | Proposed limit                                                    |
| ---------------------------- | ----------------------------------------------------------------- |
| Changed paths per event      | 12, then "more changes omitted"                                   |
| Diff depth                   | 3 levels; deeper changes report the deepest reached path          |
| Value preview                | 400 characters per value; 4,000 for on-demand reads (as Storage)  |
| Events retained by the agent | Per tool, same count and byte budgets as Console                  |
| Event rate                   | Bursts coalesced in the SDK at 60 events per second per store/key |

Values pass through the existing redaction before transport (credential keys, recognizable
tokens), and the agent checks again. A store key named like a secret (`token`, `password`,
`secret`, `authorization`) shows `(withheld)`; so does a query key part or query data field
named like one.

## 7. Protocol

- One provider module per plugin in `packages/protocol/src/`: `state-store-provider.ts` and
  `query-cache-provider.ts`, each with its event union, request/reply types and a validator,
  following `renders-provider.ts`.
- One shared module for value previews and diffs (`value-preview.ts`), reused by both
  and by Re-renders' `RenderPreview` where the shapes already match. One owner for the
  preview shape.
- New negotiated capabilities: `stateStores` and `queryCache`. `pluginState` in the
  renderer accepts them, so the Plugins markers work without new logic.

## 8. Desktop

- Plugins group: Re-renders, Zustand, React Query, in that order. Each entry follows
  the existing three states (check, "Setup", nothing without an app).
- `PluginSetup` becomes data-driven: one small table of `{ id, label, description, install,
babelOption }` and one component, instead of a Re-renders-only page. The Re-renders page
  moves onto it in the same change.
- Each tool is a small module set like Re-renders: `Zustand.tsx`, `ZustandDetail.tsx`, and
  so on, each function under 80 lines.
- Drawer tabs are not added for these tools in this plan; they stay main-area tools.

## 9. Spikes (first, not committed)

1. Call-site wrapping. **Transform verified** (2026-11-25); still to check inside Metro:
   pnpm's isolated layout, Expo Router entries and cache invalidation when `bkbPlugins`
   changes.
2. Zustand action labelling with `immer` and `persist`. **Verified** on zustand 3, 4 and 5;
   the async-window limitation is recorded in section 3.
3. React Query call sites: whether the first observer subscription stack reliably reaches
   the component on Hermes, for v4 and v5.
4. React Query v3 on RN 0.62 (JavaScriptCore): whether the cache subscription event shapes
   are close enough to share one adapter, or v3 needs its own. Refetch and Invalidate
   behaviour with `exact: true` is **verified** on v3, v4 and v5 (section 4); the event
   shapes and JavaScriptCore run are still open.
5. Removed with SQLite (2026-11-25); the findings stay in `docs/SDK-SPIKE-RESULTS.md`.
6. Removed with SQLite.
7. Overhead: diffing cost on a store that updates on every animation frame, measured once as
   a go/no-go number (not a profiling feature).

## 10. Phases and tasks

Task ids continue after BKB-135. The split follows ENGINEERING.md (no framework before its
first consumer): ValueDiff ships now because Re-renders already needs it; the plugin hook,
the Babel rules, ValueTree and the data-driven setup page ship with Zustand, their first real
consumer, and React Query reuses them.

| Task    | Scope                                                                                                                                                                                                                                                                                 | Acceptance                                                                                                                                                                                                                   |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| BKB-136 | Spikes 1–7, written up in `docs/SDK-SPIKE-RESULTS.md`.                                                                                                                                                                                                                                | Go/no-go per library and fixture, with evidence.                                                                                                                                                                             |
| BKB-137 | ValueDiff primitive; RenderDetail's before/after list migrated to it.                                                                                                                                                                                                                 | Re-renders smoke passes; 14 px, both themes, 200% zoom.                                                                                                                                                                      |
| BKB-138 | Zustand, SDK side: `@bkbdev/plugin-zustand` (diff, action labels, `trackStore`, event hub), Babel `bkb.wrap` rules, `@bkbdev/core/plugin`, one owner each for the sensitive-key rule and the value preview. No wire, no UI.                                                           | Unit tests across zustand 3, 4 and 5 (immer, persist), wrap rules through the real Babel plugin, packed install, nothing wrapped in release.                                                                                 |
| BKB-139 | Zustand end to end, events only: protocol (channel constant, payload schema, `stateStores` capability, hello field), `LoggerExtras.pluginProviders` and the logger channel, agent validation and capability, the Zustand tool (rows, detail with ValueDiff), data-driven PluginSetup. | An SDK-to-agent session test with a real store; Console never shows the channel; the desktop lists stores and updates.                                                                                                       |
| BKB-140 | `@bkbdev/plugin-react-query` end to end: events as for Zustand, plus the control channel (requests and replies, agent registry, IPC), on-demand data reads, ValueTree, Queries and Timeline views, Refetch and Invalidate.                                                            | Expo fixture with v5, RN 0.70 with v4: cache list, statuses, focus/online rows, mutations, call sites, on-demand data; Refetch and Invalidate touch only the selected key on the reporting runtime and show in the timeline. |
| BKB-141 | Documentation: plugin READMEs, `docs/PLUGINS.md`, DESIGN.md Plugins group and the two tools, decision 0008 updated.                                                                                                                                                                   | Docs match the shipped behaviour.                                                                                                                                                                                            |

Each tool task ends with the antislop Delivery Gate and real Electron screenshots in both
themes, as required by DESIGN.md section 9.

## 11. Verification

- Unit: diff and bounds, redaction of store keys and query data, call-site wrap rules, each
  provider validator (including rejection of action requests by Zustand), repeat
  grouping, Refetch/Invalidate routing to the reporting runtime only.
- Desktop smoke per tool: list, filters, detail, Copy guards, Clear, narrow accordion,
  both themes, 200% zoom, 14 px minimum.
- Native (Android emulator) per fixture, with the library versions actually installed:
  - Expo 58: zustand 5, `@tanstack/react-query` 5.
  - RN 0.70: zustand 4, `@tanstack/react-query` 4.
  - RN 0.62: zustand 3 and `react-query` 3 only if spikes 1 and 4 pass; otherwise the lower
    bound is recorded as not verified.
- Release no-op: the existing `test:release-noop` and `test:core-setup` checks extended to
  show no plugin wrapper in release bundles.
- Three fixtures do not verify every library minor version; the compatibility record lists
  exactly what ran.

## 12. Out of scope

- Writing into the app beyond React Query's Refetch and Invalidate: state edits, time travel,
  reset/remove of queries, `setQueryData`, mutation retry (Q1, P5).
- SQLite in any form (statement log, table browser), removed on 2026-11-25; see section 5.
- Redux, Jotai, MobX, Recoil, SWR, Apollo, WatermelonDB, Realm, MMKV and any SQLite driver.
- Statement plans, query analysis, render cost or any other profiling (P9).
- Persisted or exported history (P8).
- iOS verification, which follows the Android-first rule (D18).
