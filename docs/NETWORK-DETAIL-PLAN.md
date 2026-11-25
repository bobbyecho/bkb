# Network detail redesign, full bodies in the agent, logs cleared on reload

Owner-approved brief of 2026-11-25, with the owner's two later changes folded in (marked
"Owner change"). Implemented as BKB-171 and BKB-172 in [TODO.md](../TODO.md).

Owner-approved on 2026-11-25. Repo: /Users/bobbyechoprasetyo/code/personal/bkb, branch `main` (create
branch `network-detail` first). Read AGENTS.md, DESIGN.md, docs/ENGINEERING.md, docs/TYPESCRIPT.md and
docs/decisions/0009-show-development-values.md (values are never redacted). Rules: English
everywhere, max 80 lines per function (ESLint), reusable UI primitives in
apps/desktop/src/renderer/ui/, DESIGN.md spacing/tokens, text at least 14px, no em dash in UI copy.
Do NOT run desktop smokes / e2e / device probes (the owner verifies by hand). Do NOT commit.
Finish with `pnpm vitest run`, `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`.
Add TODO.md items BKB-171 and BKB-172 (format like the BKB-16x items: Delivered / Verified / Not run)
and copy this brief to docs/NETWORK-DETAIL-PLAN.md.

## BKB-171: Network detail redesign with full bodies

### Body pipeline (no size limit for copying, bounded rendering)

Today `packages/sdk/src/network/privacy.ts` drops bodies over 2 KiB ("Body exceeds 2 KiB") and JSON
bodies go through `serialize()` (50 properties per object, depth limits). Change to:

- The SDK captures the full text of any string body it already captures today (request bodies;
  response text the app materializes: XHR responseText, fetch text/json the app reads). It does NOT
  start reading fetch streams the app does not read (unchanged rule).
- The network event carries a preview: the first 32 KB of the raw text (no serialize, no parsing),
  plus `size` (UTF-8 bytes of the full text), `truncated` (boolean) and a `bodyId` when the full
  text is sent separately. Extend `NetworkBody` in packages/protocol/src/network-provider.ts and its
  zod schema accordingly; keep `state`/`reason` for omitted bodies (binary, stream, none).
- When the full body is larger than the preview, the SDK sends it once to the agent in chunks of at
  most ~192 KiB per frame (MAX_FRAME_BYTES is 256 KiB) on a dedicated wire message, NOT as log
  events (log retention is 8 MB per workspace and 64 KiB per event; the SDK event queue drops at 200).
  Use its own bounded send queue in the SDK transport (drop the oldest unsent body, never the logs).
  Validate the new message with zod in the agent like other wire messages; route it only to the
  owning workspace/target (same authorization as events).
- The agent keeps full bodies in a body store: total cap 100 MB by default, oldest evicted first, no
  per-body cap. The cap is a desktop preference ("Network bodies kept in memory", in Preferences,
  stored with the existing preferences; values like 25/50/100/200/500 MB). Bodies of a removed
  workspace/runtime are dropped with it.
- New request (renderer -> main -> agent) to read a full body by bodyId, returned in chunks the
  renderer assembles (IPC/agent exchange limits: keep each reply well under the frame limit), with a
  clear error when the body is no longer kept ("The full body is no longer kept (evicted or the app
  reloaded). Copy copies the preview."). When the full text is the preview itself (not truncated),
  no request is needed.

### Detail layout (packages: apps/desktop/src/renderer/NetworkDetail.tsx and new pieces)

```
GET  200                                     [Copy as v]  [x]
--------------------------------------------------------------
localhost:9090/v1/outlets/15/dashboard                  [Copy]
?startDate=2026-11-25T00:00:00.000Z&endDate=...&limit=20&offset=0
Duration  97.5 ms        Time  8:49:05 PM        Transport  xhr
--------------------------------------------------------------
[ Response ]  Request                                   (fixed)
--------------------------------------------------------------
> Headers  5      content-type  application/json        (fixed)
--------------------------------------------------------------
Body   application/json   2.1 MB              [Copy JSON]
+------------------------------------------------------------+
| {                                                          |  scrolls
|   "data": { ...                                            |  inside
| Showing the first 32 KB of 2.1 MB. Copy JSON copies all.   |
+------------------------------------------------------------+
```

- Header bar unchanged (toned method/status, Copy as menu, close).
- Summary always visible: URL block (host+path emphasized, query string on its own secondary line,
  Copy URL button), facts row Duration / Time / Transport. Final URL only when redirected; no
  Completion fact (fetch normally ends at the headers, XHR at load; a failed request shows its
  reason as one red sentence).
- Tabs with the existing SegmentedControl: Response (open by default) | Request. Tabs, the headers
  row and the summary stay in place; only the body box scrolls.
- In each tab: a collapsed "Headers N" row first (summary shows the count and content-type); opening
  it shows the headers as a compact key/value list (no "Name / Value" header row) with its own max
  height (about 40% of the pane) and scroll. Long values are one line, truncated; clicking a row
  expands it and shows a Copy button for that value (no hover-only actions). Request tab also has a
  collapsed "Query N" section above Headers when the URL has parameters (decoded name/value pairs).
- Body: raw text only (no tree). When the body is complete and parses as JSON, show it pretty
  printed (2 spaces); when truncated, show the 32 KB preview as received plus the notice. The body
  box fills the remaining height of the pane (flex), min height about 240px, own scroll, mono text.
  "No body" is one secondary line, no disabled button. Copy JSON is enabled for JSON bodies and copies
  the FULL body (fetching it from the agent when truncated); non-JSON bodies get Copy text. Results go
  through the existing notifications (`useCopyText` / `useNotify`), e.g. "Copied the response body
  (2.1 MB)." Copy as JSON / cURL in the bar also use the full bodies when available.
- Owner change, narrow panes: the detail does not open as a separate stacked view (no "Back to
  Network" screen). The selected row expands in place as an accordion inside the list, with the
  same mechanism as Console and AsyncStorage (`InspectionPane inline`, `InlineDetailRow`). The
  content is the same (summary, Response | Request tabs, Headers/Query rows, body box); inside
  the accordion the body box keeps its own scroll with a maximum height so the list below stays
  reachable. Wide panes keep the side detail pane.
- New reusable primitive `ui/KeyValueList.tsx` (expandable rows with Copy) with real consumers:
  Network headers and query. Split NetworkDetail into small components (summary, tabs, HeaderList,
  NetworkBody) so every function stays under 80 lines.
- Unit tests: preview cut and size, chunking and reassembly, body store cap and eviction order,
  routing/authorization of body messages, query parsing, JSON detection/pretty print, KeyValueList
  logic where testable without a DOM.

## BKB-172: Clear logs when the app reloads

When the app reloads (Metro reload, BKB Reload, Fast Refresh full reload: a new SDK runtime of the
`app` role replaces the older one of the same workspace, see `replaceOlderRuntimes` in
packages/agent/src/sdk-server.ts), the agent clears that workspace's captured data so desktop memory
stays small, like other debuggers: Console events of the app (sdk/runtime sources, all channels),
Network, Images loads, Re-renders, Zustand and React Query events, the network body store entries of
that workspace, and Native Logs of that app's device process. Owner change: the Metro bundler
output (`metro` source) of that workspace is cleared too; nothing of that workspace's captured logs
is kept across a reload. Use the existing clearing paths
(`EventBuffer.clear`, store sessions' own reset functions) instead of new ones; the renderer views
must show the cleared state without stale selections (selected rows/details close). No toggle for
now. Unit tests for: replacement clears the data of that workspace only (Metro output included),
keeps other workspaces.

## Report

List the files changed, the design choices you made where this brief left room, test counts, and
anything not done or uncertain.

## Owner revisions after the first build (2026-11-25)

- No Copy URL button; the URL is shown in full (the query wraps, nothing is cut).
- Headers and Query sections are open by default, with a larger fold arrow and no content-type
  hint beside the title (it repeated the header).
- Header and query rows are plain: one row per entry (name, then the whole value wrapped), no
  click to expand and no Copy button per row; values stay selectable.
