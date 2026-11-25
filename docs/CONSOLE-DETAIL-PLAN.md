# Brief: Console detail, Source label, LOG level, no gap markers, Jump to code fallback

Owner-approved on 2026-11-26. Repo: /Users/bobbyechoprasetyo/code/personal/bkb. You are on branch
`network-detail` at commit 4b2dc6e; first create branch `console-detail` from it (do not merge or touch
`main`). Read AGENTS.md, DESIGN.md, docs/ENGINEERING.md, docs/TYPESCRIPT.md and
docs/decisions/0009-show-development-values.md (captured values are never redacted).

The work is TODO.md items BKB-173, BKB-175, BKB-176 and BKB-177. Read them in TODO.md: they hold the
problem, the plan and the tests. BKB-174 (keeping long arguments whole) is NOT part of this task.
Suggested order: BKB-175, BKB-176, BKB-173, BKB-177.

## Rules

- English everywhere (code, comments, UI copy, tests). No em dash in UI copy. Text at least 14px.
- Max 80 formatted lines per function, including React components and tests (ESLint enforces it).
- Reusable UI under apps/desktop/src/renderer/ui/ with real consumers; reuse existing primitives
  (DetailPanel, DetailFacts, CodeSnippet, KeyValueList, Tabs, notifications via useCopyText) before
  adding new ones. Follow DESIGN.md spacing recipes and tokens.
- Do NOT run desktop smokes, e2e or device probes; the owner verifies by hand. Do NOT commit.
- Do NOT touch the owner's running BKB or their app projects.
- Finish with `pnpm vitest run`, `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`.

## Design notes for BKB-173 (owner-approved mockup)

```
WARNING                                    [copy] [</>] [x]
───────────────────────────────────────────────────────── (full width)
Time       00:04:36.655
Source     App console
Device     Pixel 9 Pro, Android 16
───────────────────────────────────────────────────────── (full width)
┌───────────────────────────────────────────────────────┐
│ Cannot connect to Metro.                              │
│                                                       │
│ Try the following to fix the issue:                   │
│ - Ensure that Metro is running ...                    │
└───────────────────────────────────────────────────────┘
Argument 2  JSON  8.1 KB          (only from the second argument on)
┌───────────────────────────────────────────────────────┐
│ { "data": { ... } }  (pretty printed, scrolls inside)  │
└───────────────────────────────────────────────────────┘
```

- One fact per row (label left in secondary text, value right). Facts above the content, no longer
  in the footer. Separators run the full width of the detail pane (edge to edge).
- A console call is recognised by the SDK console capture channel (`CONSOLE_CAPTURE_CHANNEL`,
  now `console`) with an array payload of the call's arguments. Its first argument already became
  `event.name` (cut at 512 characters); render from the payload, not from the name, so nothing
  shows twice.
- Custom SDK logs (`logger.channel('auth').info('login', {...})`) keep the name as the title and the
  payload below.
- Copy logs copies the text that is shown (arguments joined like a console prints them).
- The Source label is shared by the list column, the detail and the filter: "App console" for SDK
  console capture, "Metro" for Metro output, the channel name for custom SDK channels. Pick sensible
  labels for other existing sources (CDP runtime console, native) and list them in your report.
- List rows: first line of the message, then a short inline preview of the remaining arguments
  (strings as is, objects compact) instead of `Array(2)`.
- The narrow-pane icon-only header actions (container query in ui/primitives.css) must keep
  working.

## BKB-176 notes

`LogLevel` is in packages/protocol; check every switch/map over levels (desktop filters, colours in
styles.css `.log-level.*`, agent Metro/CDP/native paths, plugins) so nothing breaks. LOG uses a
neutral tone (not the info blue).

## BKB-177 notes

apps/desktop/src/main/metro-symbolicate.ts, apps/desktop/src/main/log-source.ts,
packages/agent/src/metro-registration.ts (`pruneIdleMetros`), packages/agent/src/metro-loopback.ts,
packages/agent/src/metro-endpoint.ts (`assertMetroOwnership`, `metroEndpointKey`). Keep the existing
security checks (loopback only, no credentials, refuse an origin another workspace owns).

## When done

Update TODO.md for BKB-173/175/176/177 in the style of BKB-171 (Delivered / Verified / Not run),
copy this brief to docs/CONSOLE-DETAIL-PLAN.md, and report: files changed, design choices where this
brief left room, test counts, and anything not done or uncertain.

## BKB-174: Console keeps long console arguments whole

Owner-approved on 2026-11-26. Same repo and branch as before (`console-detail`, uncommitted work from
BKB-173/175/176/177 plus the owner's small fixes are in the tree; keep them, do not commit). Same rules
as docs/CONSOLE-DETAIL-PLAN.md: English, 80-line functions, reusable UI primitives, DESIGN.md tokens,
14px text, no e2e/desktop smokes/device probes, finish with `pnpm vitest run`, `pnpm typecheck`,
`pnpm lint`, `pnpm format:check`, `pnpm build`. Decision 0009: captured values are shown whole.

## Problem

`packages/sdk/src/serialize.ts` cuts every string at 4,000 characters (`[truncated]`), objects at 50
properties / depth 5 / 200 nodes / 12,000 characters, and replaces a payload whose JSON exceeds 16,000
characters with `{ truncated, preview }`. The transport also refuses frames over 16,000 characters /
60,000 bytes. Owner's case: `console.log('/outlets/15/dashboard', JSON.stringify(response))` shows
"Argument 2 Text 3.9 KB" cut mid-value, so it is not even pretty printed as JSON.

## Plan

Reuse the full-body pipeline built for Network in BKB-171 (read docs/NETWORK-DETAIL-PLAN.md and the
code: `packages/sdk/src/network/full-bodies.ts`, `body-queue.ts`, the `network-body` wire message,
`packages/agent/src/network-bodies.ts` NetworkBodyStore, the `network-body` agent command, `bkb:network-body`
IPC, `apps/desktop/src/renderer/network-body.ts` readFullBody). Do not build a second pipeline. If the
names become misleading, generalize them (for example "full value" / `bodyId` kept as the id), keeping
the existing Network behaviour and tests green.

1. SDK console capture (`console-capture.ts`, and the CDP runtime console path only if it is cheap;
   say in the report if you skip it): for each argument, the event carries a preview. A string argument
   longer than the preview, and an object/array argument whose full JSON (circular-safe, no property or
   depth limit; Errors as name/message/stack) is longer than the preview, is sent once in full through
   the body queue with an id; the argument's preview records `size` (UTF-8 bytes), `truncated` and the
   id. Fit the whole event under the transport limits the way `full-bodies.ts` fits network events
   (shrink the longest previews). Choose the preview length so a typical event fits; document it.
   Custom SDK logs (`logger.info(name, payload)`) keep today's serializer; only console calls change.
2. Agent: store these values in the same store, scoped to the sending runtime/workspace, same
   authorization, same cap and eviction, cleared on Clear logs, on app reload (BKB-172 paths) and with
   the runtime/workspace. The Preferences cap is shared; rename its label to cover both (for example
   "Network bodies and long log values kept in memory") without breaking the saved preference.
3. Desktop Console detail (`console-call.ts`, `LogEventDetail.tsx`): a cut argument loads its full value
   automatically when the log is selected, when its size is at most 1 MB; then it renders like a
   complete one (strings raw, complete JSON pretty printed, the "Argument N JSON 8.1 KB" label with the
   full size). Larger ones show the preview with the same kind of notice Network uses ("Showing the
   first 32 KB of 2.1 MB. Copy logs copies all.") and Copy logs fetches the full value. A value no
   longer kept shows the preview and a one-line notice. The list row preview stays the short preview.
4. Tests: preview/size/id for long strings and large objects, event fitting under the frame limits,
   that custom SDK logs are unchanged, store routing/clearing for log values, the desktop helper that
   decides load vs notice, and Copy logs assembling full values.

## When done

Update TODO.md BKB-174 in the BKB-171 style (Delivered / Verified / Not run), append this brief to
docs/CONSOLE-DETAIL-PLAN.md as a "BKB-174" section, and report: files changed, design choices, test
counts, anything not done or uncertain.

## Owner additions (2026-11-26)

- Any argument that is JSON (an object or array, or a string whose full value parses as JSON) is
  always shown pretty printed with `JSON.stringify(value, null, 2)`; a cut preview that cannot be
  parsed stays raw with the notice.
- Each argument block gets its own Copy button inside the box, top right, icon only, always visible
  and reachable by keyboard, a reusable option of the code box primitive (`ContentBox`). Correction:
  no visible text and no tooltip (no `title`), only an aria-label ("Copy message" for the first
  block, "Copy argument N" for the others). It copies that one argument's full value (fetched from
  the agent when cut, pretty JSON for JSON) through `useCopyText`. Copy logs in the header stays
  and copies everything.
