# 0008: Zustand, React Query and SQLite plugins

Status: owner-approved on 2026-11-24 ([plan](../STATE-PLUGINS-PLAN.md), revision 2).
Not implemented yet; tasks BKB-136 through BKB-143.

## Context

D20 of the workbench plan left Zustand and React Query plugins as ideas. The owner asked for
both, plus SQLite, with logs that a developer understands at a glance.

## Decision

1. Three packages, `@bkb/plugin-zustand`, `@bkb/plugin-react-query` and `@bkb/plugin-sqlite`,
   enabled only by listing them in `bkbPlugins`. No developer code beyond that. Zustand and
   React Query: the Babel plugin wraps the store and `QueryClient` creation calls in project
   files with a tracker, using call-site rules the plugin package declares under `bkb.wrap`.
   SQLite: the plugin patches the installed driver at run time (the Babel plugin only
   resolves it from the project root). No library import is rewritten (spikes, BKB-136).
2. Each has its own tool in the Plugins sidebar group with the existing three-state marker
   and a data-driven setup page. Their events do not go to Console; the generic SDK
   log/table/span API is unchanged.
3. The tools are read-only, with one exception: React Query offers Refetch and Invalidate for
   exactly one selected key, routed to the runtime that reported it. Refetch is refused for a
   query without a usable `queryFn` (it would end in `error`) and for a disabled query, in
   every library version, and is sent with `cancelRefetch: false`. No state editing, time
   travel, query reset, `setQueryData`, mutation retry or SQL execution.
4. Rows lead with the change and use names from the code (store variable, action key, query
   key as written, SQL as the driver received it). Full values are read on demand. Every row
   with a call site offers Jump to code; Copy produces pasteable code.
5. SQLite starts with `expo-sqlite`, then `@op-engineering/op-sqlite`; other drivers use an
   explicit adapter. It is a statement log only; a table browser is a later decision.
6. Delivery order: Zustand, React Query, SQLite. Zustand introduces the shared ValueDiff and
   ValueTree primitives; Re-renders' before/after list moves onto ValueDiff.
7. History is bounded and in memory with Clear. Durations are shown as measured facts; there
   is no profiling or query analysis.
8. Library dependencies are added only to the three approved fixtures; no new fixture
   projects.

## Consequences

- `BkbPlugin` gains a `start` hook with a small context (`capability`, `send`, `onRequest`).
- Three new provider protocol modules and one shared value-preview module; new capabilities
  `stateStores`, `queryCache` and `sqlite`.
- React Query's two actions are the first plugin requests that change app state; they must be
  validated, bounded to one key and routed by verified target identity.
- Library version coverage is recorded per fixture; three fixtures do not verify every minor.
