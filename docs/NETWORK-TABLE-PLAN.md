# Network table in the style of Chrome DevTools

Status: approved 2026-12-06 and built as BKB-233 to BKB-235 (see section 8 for where the build
differs). Task ids start at BKB-233.
Scope: the request list (the table) of the desktop Network tool. Nothing here changes capture,
the wire protocol or the detail panel.

## 1. Request

Make the table columns and cell values look like the Network panel of Chrome DevTools, except the
Initiator column (BKB does not capture one). The Type column is adapted to what BKB knows today.

## 2. Analysis

### 2.1 What the table shows today

`apps/desktop/src/renderer/NetworkTable.tsx`, `DataTable layout="request"`:

| Column   | Value today                                                                         |
| -------- | ----------------------------------------------------------------------------------- |
| Method   | coloured badge (GET green, POST orange, ...)                                        |
| URL      | the whole URL, wrapped over as many lines as needed (`ui-wrap`)                     |
| Status   | `row.status` verbatim: `200`, `error`, `abort`, `timeout`, `Pending`, `interrupted` |
| Size     | `formatBytes` (1024 base, `KB`), or the word `Unavailable`                          |
| Duration | `durationMs.toFixed(1) + ' ms'`, or the word `Unavailable`                          |

### 2.2 What Chrome shows (the two screenshots)

Default columns: Name, Status, Type, Initiator, Size, Time. One text line per row.

| Column | Chrome value                                                                                                                                          |
| ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Name   | last path segment plus query (`outlets`, `financials?startDate=...`), cut with an ellipsis; full URL on hover; `data:image/png;base...` for data URLs |
| Status | the number (`200`, `304`, `204`); `(failed)`, `(canceled)`, `(pending)` for the rest; failed rows are red                                             |
| Type   | resource type (`document`, `script`, `xhr`, `fetch`, `png`, `jpeg`, `font`), the MIME type when unknown                                               |
| Size   | decimal units with one decimal (`0.3 kB`, `3.4 kB`, `1.3 kB`); `(memory cache)` and `(disk cache)` for cache hits                                     |
| Time   | whole milliseconds under one second (`706 ms`, `0 ms`), then seconds (`1.04 s`)                                                                       |

### 2.3 Gaps between the two

1. **Name.** BKB wraps the full URL. A list of 50 requests to the same host is hard to scan, and
   the part that tells requests apart (the last segment) is at the far end of a long line.
2. **Status.** BKB prints raw outcome words (`error`, `abort`, `Pending`). Chrome's parenthesised
   words read as states, not as values, and cannot be confused with a status code.
3. **Type.** BKB has no Type column. Its filter knows Fetch/XHR and Image, and each event has a
   `transport` (`fetch`, `xhr`, `android-okhttp`) and, for images, `image.format`.
4. **Size and Time.** Different units and rounding (`KB` base 1024 against `kB` base 1000; `12.3 ms`
   against `12 ms`), and `Unavailable` where Chrome shows `-` or `(pending)`.
5. **Method.** Chrome hides it by default. BKB shows it first. See open question Q1.
6. **Row emphasis.** Chrome colours the whole row red for a failed request; BKB colours only the
   status cell.

### 2.4 Data BKB has, and what it cannot honestly show

- Size: BKB knows the body the app read (text body size from the JavaScript hook, `bytes` from
  OkHttp). It does not know the transfer size on the wire, so Chrome's two-line `transferred /
resource` cell is not reproduced. The header tooltip and the cell tooltip say what the number is.
- `(memory cache)`: no row exists for it (owner decision, plan NETWORK-IMAGES-PLAN section 14).
  `(disk cache)` is shown when `end.httpCache === 'cache'`. `conditional` (HTTP 304) already
  arrives as status 304.
- Initiator: not captured, not shown, not planned.
- Latency (time to first byte, `end.ttfbMs`) is a second line in Chrome's large-rows mode only. It
  stays in the detail panel.

## 3. Target design

Columns: **Name | Status | Type | Size | Time** (plus Method, see Q1). One text line per row.

### 3.1 Name

`requestName(url)` in a new `network-name.ts`, pure and unit tested:

- last non-empty path segment plus the query string, percent-decoded for display
  (`decodeURIComponent` inside try/catch, falls back to the raw text);
- path ending in `/`, or no path: the host (`localhost:8081`);
- `data:` URL: the first 20 characters, then `...`;
- text that does not parse as a URL: the whole text.

The cell is a single line with `text-overflow: ellipsis`. The row button keeps
`aria-label="METHOD full-url"`, and the full URL is in `title`. Search still matches the full
URL. Values are never redacted (decision 0009).

### 3.2 Status

`statusLabel(row)` in `network-tone.ts`, next to `statusTone`, used by the table and by the badge
in `NetworkDetail` so both say the same thing:

| Row state                          | Label                   | Tone     |
| ---------------------------------- | ----------------------- | -------- |
| response with a status             | the number              | as today |
| outcome `error`                    | `(failed)`              | danger   |
| outcome `timeout`                  | `(timed out)`           | danger   |
| outcome `abort`                    | `(canceled)`            | danger   |
| outcome `interrupted`              | `(interrupted)`         | danger   |
| no end yet                         | `(pending)`             | neutral  |
| target disconnected before the end | `(disconnected)`        | neutral  |
| no start kept (`partial`)          | label plus ` (partial)` | as today |

`row.status` itself is not changed, so the protocol and its tests stay as they are. The cell
gets a `title` with the sentence from `NetworkSummary` (`The request failed before a response
arrived.`), which answers the question the owner just had without opening the detail.

### 3.3 Type (adapted to BKB)

`requestType(row)` in a new `network-type.ts`:

| Row                                 | Type value                                                                                     |
| ----------------------------------- | ---------------------------------------------------------------------------------------------- |
| JavaScript hook, transport `fetch`  | `fetch`                                                                                        |
| JavaScript hook, transport `xhr`    | `xhr`                                                                                          |
| native (`android-okhttp`) image row | image format: `png`, `jpeg`, `webp`, `gif`, ... from `end.image.format`, else the MIME subtype |
| native non-image row                | MIME subtype of the response (`json`, `html`, `plain`), else `other`                           |
| no response yet (native, pending)   | `-`                                                                                            |

This is the same split the Fetch/XHR and Image filter segments already use (`isFetchRow`,
`isImageRow`), so a row's Type and the segment that lists it agree. An image loaded through
`fetch` reads `fetch`, as in Chrome. No icon and no thumbnail (decision 0011). Labels are lower
case like Chrome. `svg+xml` is shown as `svg`.

### 3.4 Size

`formatTransferSize(bytes)` in `network-body.ts` (or a sibling), Chrome's format: base 1000,
`B` below 1000, then `kB` and `MB` with one decimal (`0.0 kB`, `3.4 kB`, `2,555 kB` is written
`2.6 MB` here because BKB does not group digits). Cell rules:

- `end.httpCache === 'cache'`: `(disk cache)`;
- known size: the formatted value, tooltip `Body bytes the app read, not the size on the wire`;
- no end yet: empty;
- ended, size unknown: `-`, tooltip `The collector did not report a size`.

The detail panel and the image facts block keep `formatBytes` (1024 base). Open question Q2 asks
whether to move them to the same base so one request never shows two sizes.

### 3.5 Time

`formatDuration(ms)`: under 1000 ms the rounded whole number (`706 ms`), from 1 s two decimals
(`1.04 s`), from 60 s `1.2 min`. Pending: `Pending`. Ended without a duration: `-`. The detail
summary uses the same function.

### 3.6 Failed rows

A row whose status tone is danger gets `data-failed="true"`; CSS colours its Name text with the
existing `--danger-text` token (contrast already verified for that token). The selected-row marker
and background are untouched.

### 3.7 Layout

`ui-table--request` in `ui/primitives.css`: Name takes the remaining width, Status 7rem, Type 6rem,
Size 7rem, Time 6rem; `min-inline-size` drops from 42rem to 34rem because Name now truncates
instead of wrapping. The narrow pane keeps the accordion detail (`InlineDetailRow`) and a
`colSpan` computed from the column list. Text stays at least 14 px; nothing relies on smaller type.

## 4. Out of scope

Initiator; Waterfall; resizable, reorderable or hideable columns and the column right-click
menu; sorting by clicking a header (the toolbar sort stays); the large-rows two-line mode;
type icons and thumbnails; Domain, Protocol, Remote Address and Cookies columns; changing capture
or the protocol. Each could be a follow-up; none is needed for the look the owner asked for.

## 5. Phases

One worktree, one branch `network-table`, merged to main after phase 3 (create the worktree before
the first code change, remove it after the merge).

| Phase | Task    | Content                                                                                                                                             | Tests                                                                                                                                                                                                                                                                                                  |
| ----- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1     | BKB-233 | Pure functions: `requestName`, `statusLabel`, `requestType`, `formatTransferSize`, `formatDuration`                                                 | `network-name.test.ts`, `network-type.test.ts`, additions to `network-tone.test.ts` and `network-body-view.test.ts`: data URL, root path, query only, invalid URL, percent-encoding, every outcome, each transport and image format, size and time boundaries (999 B, 1000 B, 999.9 ms, 1000 ms, 60 s) |
| 2     | BKB-234 | `NetworkTable` columns and cells, `data-failed`, CSS `request` layout; `NetworkDetail` badge and `NetworkSummary` use the shared label and duration | a render test of one row per state (pending, 200, 304, failed, timeout, cache, image, fetch); `colSpan` follows the column list                                                                                                                                                                        |
| 3     | BKB-235 | Docs (`docs/NETWORK.md` table description, `DESIGN.md` only if a recipe changes), TODO entries, final checks                                        | `pnpm vitest run`, `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`                                                                                                                                                                                                                    |

Each function stays at or below 80 lines. All identifiers, comments and UI copy are English, with
no em dash in copy. No device run is needed: the change is renderer-only. Desktop smokes are not
run unless the owner asks; the manual checklist is below.

Manual checklist for the owner: both themes and 200% zoom; a long URL is cut with an ellipsis and
shows in full on hover and in the detail; the failed login from the Android emulator reads
`(failed)` in red; an image row reads `png`, `jpeg` or `webp`; a `fetch` row reads `fetch`; a
pending row reads `(pending)`; a 204 reads `0.0 kB`; a narrow window still opens the detail in
place under its row.

## 6. Risks

- **Name loses the host.** Two requests with the same last segment on different hosts look alike.
  Mitigation: the full URL is in the tooltip, the selected row's detail starts with the whole
  address, and the search box matches the full URL. If this proves too lossy, a second line with
  the host (Chrome's large-rows mode) is the follow-up.
- **Size base.** Moving the table to base 1000 while the detail uses base 1024 would show two
  numbers for one body. Q2.
- **Tests that assert the old words** (`Unavailable`, `error`, `abort`) in the renderer tests will
  change in phase 2; the protocol tests do not, because `row.status` is unchanged.

## 7. Open questions (recommendations first)

- **Q1: Method column.** Chrome's default has none. Recommendation: keep a narrow Method column
  right after Name, as the one deviation, because a failed `POST /login` is the case BKB is used
  for and Chrome users get the method from the row's detail only after a click. Alternative: drop
  it and show the method only in the detail and the tooltip.
- **Q2: Size base everywhere.** Recommendation: yes, switch `formatBytes` to Chrome's base 1000
  (`kB`) in the table, the detail, the image facts and the body limits in one pass, so one request
  never shows two sizes. Alternative: change only the table.
- **Q3: Failed row colour.** Recommendation: colour the Name and the Status red for failed rows,
  as Chrome does. Alternative: keep only the Status cell coloured, as now.

## 8. Decisions and where the build differs

- Q1 (keep Method), Q3 (red failed rows) and the `fetch` / `xhr` Type values were approved as
  recommended.
- Q2: `formatBytes` writes Chrome's units everywhere BKB shows a size (Network, image facts, body
  sizes, Assets and the Console). A first build kept powers of 1024 and `KB` for Assets and the
  Console under `formatBinaryBytes`; the owner then asked for one unit, and that function is gone.
- `formatDuration`, the size and time cells and `networkCells(row)` (everything one table row
  shows) live in `network-cell.ts`, not in `network-body.ts`, so the table is tested as a pure
  function. The planned render test was dropped: the tests project has no DOM types, and no
  existing test renders a DOM component.
- `outcomeSentence` moved from `NetworkSummary` to `network-tone.ts` so the Status tooltip and the
  detail summary say the same sentence. The image facts block keeps its own time format
  (`88.0 ms`).
- A 204 with an empty body reads `0 B` (Chrome's `0.0 kB` counts header bytes BKB does not see).
- `min-inline-size` of the table stays 42rem: the fixed Method, Status, Type, Size and Time
  columns take 33rem, leaving Name 9rem at the narrowest.
