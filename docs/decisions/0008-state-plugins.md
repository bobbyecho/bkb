# 0008: Zustand and React Query plugins

Status: owner-approved on 2026-11-24 ([plan](../STATE-PLUGINS-PLAN.md), revision 2) and
implemented (BKB-136 through BKB-141); the guide is [PLUGINS.md](../PLUGINS.md). SQLite was taken out of scope on
2026-11-25 (owner); see the last section.

## Context

D20 of the workbench plan left Zustand and React Query plugins as ideas. The owner asked for
both, with logs that a developer understands at a glance.

## Decision

1. Two packages, `@bkb/plugin-zustand` and `@bkb/plugin-react-query`,
   enabled only by listing them in `bkbPlugins`. No developer code beyond that. Zustand and
   React Query: the Babel plugin wraps the store and `QueryClient` creation calls in project
   files with a tracker, using call-site rules the plugin package declares under `bkb.wrap`.
   No library import is rewritten (spikes, BKB-136).
2. Each has its own tool in the Plugins sidebar group with the existing three-state marker
   and a data-driven setup page. Their events do not go to Console; the generic SDK
   log/table/span API is unchanged.
3. The tools are read-only, with one exception: React Query offers Refetch and Invalidate for
   exactly one selected key, routed to the runtime that reported it. Refetch is refused for a
   query without a usable `queryFn` (it would end in `error`) and for a disabled query, in
   every library version, and is sent with `cancelRefetch: false`. No state editing, time
   travel, query reset, `setQueryData` or mutation retry.
4. Rows lead with the change and use names from the code (store variable, action key, query
   key as written). Full values are read on demand. Every row
   with a call site offers Jump to code; Copy produces pasteable code.
5. Delivery order: Zustand, then React Query. Zustand introduces the shared ValueDiff and
   ValueTree primitives; Re-renders' before/after list moves onto ValueDiff.
6. History is bounded and in memory with Clear. Durations are shown as measured facts; there
   is no profiling or query analysis.
7. Library dependencies are added only to the three approved fixtures; no new fixture
   projects.

## Consequences

- `BkbPlugin` gains a `start` hook with a small context (`capability`, `send`, `onRequest`).
- Two new provider protocol modules and one shared value-preview module; new capabilities
  `stateStores` and `queryCache`.
- React Query's two actions are the first plugin requests that change app state; they must be
  validated, bounded to one key and routed by verified target identity.
- Library version coverage is recorded per fixture; three fixtures do not verify every minor.

## SQLite (removed on 2026-11-25)

The owner took SQLite out of this decision. The earlier text proposed `@bkb/plugin-sqlite` for
`expo-sqlite` (then `op-sqlite`) as a read-only statement log, with a table browser left for
later. Nothing was built. The spike findings (run-time patching of `SQLiteDatabase`, and a
file-based table browser as a driver-independent alternative) are in
`docs/SDK-SPIKE-RESULTS.md`; reopening SQLite needs a new decision.

## What shipped, and where it differs from the text above

- Events travel on reserved `bkb.*` channels through the normal bounded transport, announced by
  `LoggerExtras.pluginProviders` and the hello `plugins` field. The generic `BkbPlugin.start`
  with `send` and `onRequest` considered at first was not built.
- Requests and replies (refetch, invalidate, read data, resync) use their own control channel:
  `PluginProvider.handleCommand` on the app side, `PluginControl` in the agent.
- Zustand and React Query are wrapped at the call site (`bkb.wrap` in each package's
  `package.json`), not by redirecting library imports.
- A store update carries at most twelve changed paths, not twenty: the serializer keeps 200
  nodes per payload and would cut a larger update silently.
- Follow-ups (BKB-142): Zustand reads a store's current state on request, both tools open the
  code where the store or client is created (not where a query is used). Neither plugin has a
  Pause control: the owner judged them not verbose enough to need one, and a Pause for them was
  built and removed.
  The lists use the shared DataTable rather than the Console log-row recipe.
- React Query gained an `Idle` status (a query with no data is not Fresh) and a `resync` command
  so that Clear history does not empty the cache view.
- Shared pieces: one sensitive-key rule, one value preview, one event hub (`@bkb/core/plugin`),
  ValueDiff and ValueTree primitives and the `timeline` DataTable layout.
