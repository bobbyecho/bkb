# Handoff brief: slimmer bkb.config.json, `bkb init` CLI, Metro page

Note (decision 0011, 2026-12-06): the Images tab and `@bkbdev/core/images*` described below were
removed. This record keeps the history. See [decision 0011](decisions/0011-network-images-replace-images-tab.md).

The owner groomed and approved this plan on 2026-11-25. You own the implementation.

## BKB-146: slimmer bkb.config.json

Today `packages/agent/src/pairing-file.ts` writes:
`{ enabled, projectId, connection: { endpoint, token }, app: { id, name }, metro: { port } }`.

Target shape:

```json
{
  "projectId": "8d2f…",
  "token": "a91c…",
  "app": { "id": "com.example.app", "name": "example" },
  "metro": { "port": 8082 }
}
```

- `enabled`: remove from the file, the `BkbConfig` type and the placeholder logic
  (`PLACEHOLDER_PROJECT`, `existing.enabled === false` ownership). The code option `enabled`
  beside `config` (`ConnectionOptions`) stays.
- `connection.endpoint`: removed from the default file. The desktop SDK listener
  (`packages/agent/src/local-listener.ts`, `sdk-server.ts`) uses a fixed default port **8347**
  (outside Metro 8081-8120, React DevTools 8097, Expo 19000-19002). Existing installs with a
  saved random port move to 8347 on the next start when it is free. The SDK derives
  `ws://127.0.0.1:8347` when the file has no endpoint. `connection.endpoint` stays an optional
  override, written by the desktop only when the listener is not on the default port, and used
  by LAN setup.
- Token: keep, flattened to top-level `token`. Whoever writes the file first (CLI or desktop)
  generates it; the desktop adopts `projectId` and `token` from an existing valid file when
  adding a project (extend `configuredProjectId` in `packages/agent/src/projects.ts`) and keeps
  the file's token when rewriting.
- `app.name`: KEEP (owner decision: developers may prefer their own naming).
- `metro.port`: keep (desktop-only consumer).
- @bkbdev/core is unpublished, so no backward compatibility in the SDK. The desktop rewrites old
  files on Connect (precedent: `migrateLegacyFile`). Update SDK types, `snapshotConfig`
  validation, `resolveConnection`, Babel plugin, desktop writer/reader, SetupChecklist copy,
  LAN setup, fixtures' files, `packages/sdk/README.md`, docs mentioning the old keys.

## BKB-147: `@bkbdev/cli` with `bkb init`

- New package `packages/cli`, name `@bkbdev/cli`, bin `bkb` (`npx @bkbdev/cli init`).
- **Must run on Node 14** (RN 0.62 fixture uses Node 14 and npm 6): no `util.parseArgs`, no
  `fetch`, no `node:` specifier assumptions that break on 14, CJS output. Verify on Node 14.
- Reuse agent logic by bundling (detect app ID, `chooseMetroPort`, gitignore, config writer);
  do not duplicate it and do not publish `@bkb/agent`. If the shared code needs Node 18 APIs,
  split it so the CLI path stays Node 14 compatible.
- Structure for later agent use: `bkb <command>`, `--json` output, `--yes`, `--dry-run`.
  Only `init` is in scope now.
- Steps of `bkb init` (idempotent):
  1. Validate a `react-native` dependency (same rule as `inspectProject`); detect Expo and
     package manager (owner of detection today: `apps/desktop/src/renderer/package-manager.ts`;
     move it to a shared place if reused, do not copy).
  2. If `@bkbdev/core` is missing, print the install command for the package manager, or run it
     after confirmation (`--yes` skips the question).
  3. Write `bkb.config.json` (BKB-146 shape): new projectId and token, detected `app.id`,
     `app.name` from package.json, `metro.port` = first free port from 8081 not reserved by
     another BKB project on this machine. Read the desktop's saved project list from its app
     data **read-only** (never write the desktop's files) and each project's `metro.port`; if
     the app data is missing, only scan listening ports. Add the file to `.gitignore`.
     An existing valid file is not overwritten: fill missing fields; `--force` regenerates.
  4. Babel plugin: insert `'@bkbdev/core/babel'` into `plugins` using AST positions and a text
     splice (no reformatting). Support babel.config.js, .babelrc, babel.config.json and the
     package.json `babel` key. Expo without a Babel config: create babel.config.js with
     `babel-preset-expo`, only after `require.resolve('babel-preset-expo', { paths: [root] })`
     succeeds (pnpm may not hoist it); otherwise print instructions. Too dynamic: no edit,
     print manual instructions.
  5. `import '@bkbdev/core/register'` as the first statement of the entry:
     - package.json `main` is a file in the project: prepend the import (`require` for CJS).
     - `main` is a package (`expo-router/entry`, `node_modules/expo/AppEntry.js`): create an
       `index.js` wrapper `import '@bkbdev/core/register'; import '<original main>';` and point
       `main` at it. Ask first (changes package.json) unless `--yes`.
     - No `main` and no `index.*` (Expo falls back to `expo/AppEntry`): create the same
       wrapper `index.js`.
     - RN CLI with a non-default main module: read `getJSMainModuleName` (MainApplication) and
       `bundleRoot` (AppDelegate); unclear means manual instructions.
     - `index.js` exists but is not the entry: stop with instructions, never guess.
     - Import already present: no duplicate; present but not first: warn.
  6. Print the changed files and: "Restart Metro with --reset-cache (Expo: --clear)."
- Verify in the three fixtures (on copies or with git restore afterwards), including dry-run.

## BKB-148: Metro page

- Sidebar label **Metro**; bottom group becomes `Setup · Metro · Preferences`
  (`settingsDestinations` in `apps/desktop/src/renderer/WorkspaceChrome.tsx`, `View` union).
  Machine-wide view (all projects). The "Metro" disclosure in Setup (`MetroSection.tsx`,
  including the Attach Metro form and build output attach) moves here; the Setup checklist's
  Metro row links to it ("Manage Metro").
- Rows, merged by loopback port:
  1. Metros BKB started (`store.metroProcesses`)
  2. Saved endpoints per project (`project.metroEndpoints`)
  3. Ports reserved by `metro.port` in each project's bkb.config.json
  4. Metros listening on 8081-8120 that BKB does not know (owner wants these stoppable too),
     project root from the `x-react-native-project-root` header of `/status`.
- Layout: PanelHeader "Metro" with subtitle "Metro servers on this Mac that BKB started,
  attached or reserved a port for." and actions Scan ports, Attach Metro. DataTable grouped
  "Running" / "Not running"; columns Port (Geist Mono, first), Project ("This project" marker
  for the selected one; root path for unknown), Status in words (Started by BKB, Started outside
  BKB, Not added to BKB, Starting, Port reserved, Saved endpoint, Error), Apps connected, row
  actions. Row selection opens the InspectionPane detail: endpoint URL with Copy, project root,
  PID and command, Node version for BKB-started, reservation, connected apps, Attach/Detach
  build output, Open in Console (Metro source filter).
- Actions: Restart (BKB-started only, existing `restart`), Stop, Forget (existing semantics),
  Reconnect, Use another port (moves `metro.port` via `chooseMetroPort`).
- Stop: BKB-started uses `MetroProcessService.stop`. Others: confirmation dialog naming port,
  PID and command ("Stop the Metro on port 8082? It was started outside BKB (pid 4312). Apps
  loaded from it lose Fast Refresh until it starts again." / Stop Metro / Cancel). SIGTERM
  first; if the port still answers after 5 s, the button becomes Force stop (SIGKILL).
- Kill safety: only a PID that listens on that port per `lsof` AND whose port answers `/status`
  with `packager-status:running`. A non-Metro occupant shows its name and PID, no Stop.
  EPERM gets a human message. macOS only (lsof).
- States: empty ("No Metro is running or saved. Connect starts the project's Metro." + Attach
  Metro), scanning ("Scanning ports 8081 to 8120…"), errors as one sentence with raw output in
  a disclosure. Scan on open, after each action and on Scan ports; no continuous polling.
  BKB-started status stays live through the snapshot. Keyboard reachable, focus returns after
  the dialog.
- Command palette: "Open Metro", "Stop Metro on port N".
- Plumbing: protocol `metroServers` in the snapshot (port, endpoint, workspaceId?,
  projectRoot?, origin bkb|external|unregistered, status, pid?, command?, reservedBy);
  agent modules for scan/merge and stop; commands `stopMetro(port, { force })`,
  `moveMetroPort(workspaceId)`; main/preload IPC; unit tests (merge, refusing non-Metro kill),
  and one real-app check with a fixture Metro.

---

# Follow-up brief: plugin toolbar inset, Metro row actions, Metro Apps column

The owner approved this on 2026-11-25 after reviewing BKB-148. Same branch `metro-cli-config`,
same rules as before (AGENTS.md, DESIGN.md, antislop `during`, 80-line functions, English, no
Claude attribution, commit per task, no push, no PR). Add BKB-149, BKB-150 and BKB-151 to
TODO.md and append this brief to docs/METRO-CLI-CONFIG-PLAN.md (scratchpad copies can vanish).
Order: BKB-149, BKB-150, BKB-151.

## BKB-149: Zustand and React Query toolbars match Console / Native Logs

Root cause: all five tools already use `ui/Toolbar`. The difference is the view container.
`.zustand-view` and `.react-query-view` are missing from the selector lists at
`apps/desktop/src/renderer/styles.css:336` (flex column layout) and `styles.css:346`
(`container-type: inline-size` and `--log-inset`). With `--log-inset` undefined,
`padding: var(--space-3) var(--log-inset)` on `.ui-toolbar` is invalid and falls back to 0, so the
search touches the sidebar, Clear touches the right edge and there is no gap below the header;
the narrow-pane container queries (two rows under 900px, icon-only under 520px) also never apply.

Fix:

- One shared class `ui-tool-view` on the sections of Console/Native Logs, Network, Images,
  AsyncStorage, Zustand and React Query. It replaces the two enumerated selector lists and the
  empty-state rule at `styles.css:1720` (and the `.logs-view` narrow override around line 902
  if it applies to all). Feature classes stay for their specific rules. Check Re-renders too.
- The Queries | Timeline segmented control stays in the actions slot at the compact 32px height.
- Unchanged: no Pause in the plugin tools (removed on purpose in BKB-142); the disabled Clear
  look is the shared primitive's disabled state.
- Verify with screenshots of Console, Native Logs, Zustand, React Query at 1440px, under 900px,
  under 520px, both themes; add a desktop smoke check that toolbar inset and position match
  across these tools.

## BKB-150: Metro row actions, one primary action plus a ⋯ menu

Problem: up to four labelled buttons per row wrap to two lines (rows lose the 36px Data row
height), two red buttons per row, and each row has a different arrangement.

Design:

- Rows stay one line, 36px. The actions column is narrow and right-aligned; its "Actions"
  header stays for screen readers but is visually hidden.
- One primary action per row by state, as a 32px ghost IconButton with tooltip and aria-label
  ("Stop Metro on port 8081"):
  - Running: Stop (new square `stop` icon; ghost, red on hover/focus per the Danger recipe).
  - Saved endpoint, not running: Reconnect (`refresh` icon).
  - Port reserved: no primary action, menu only.
- A ⋯ menu with the rest, by state: Restart (BKB-started only), Reconnect, Open in Console,
  Copy URL, Use another port; then a separator and Forget last, in the danger colour.
  Unavailable items are disabled with the reason, like the device menu.
- Force stop stays a labelled red button in the row only while a Stop has not finished after
  5 s (the one exception: urgent and temporary).
- Row click still opens the detail pane, which keeps every action as labelled buttons.
- Keyboard: Enter/Space opens the menu, Up/Down move between items, Escape closes and returns
  focus to ⋯. Pressing an action button never selects the row. No hover-only actions.

Code:

- New primitive `ui/ActionMenu.tsx` extracted from `DeviceMenu.tsx` (⋯ IconButton, popover
  `role="menu"`, items with label, optional description, danger, disabled with reason, the
  outside-press close handling). Migrate DeviceMenu as the first consumer, Metro as the second.
- `MetroActions.tsx`: `row` placement becomes the icon button plus ActionMenu; `detail` keeps
  labelled buttons.
- `metro-rows.ts`: replace `inRow: boolean` with a primary-action marker; add Copy URL and Open
  in Console to the action list.
- `ui/Icon.tsx`: add one `stop` glyph (square). `refresh`, `more`, `copy`, `terminal` exist.
- Update DESIGN.md (primitive list, Metro page description) in the same change.
- Tests: unit tests for the primary action per state; update the Metro page smoke for Stop via
  the icon, the ⋯ menu by keyboard, Forget from the menu, and that the row height stays 36px
  with the most actions.

## BKB-151: replace the Metro "Apps connected" column

Finding: `connectedApps` (`apps/desktop/src/renderer/metro-rows.ts:52`) counts connected
**Metro debugger targets** (pages Metro lists, attached in `packages/agent/src/metro.ts:145`)
whose endpoint port matches. SDK runtimes (`@bkbdev/core`) carry no `metroEndpoint`, so they are not
counted: the owner saw 0 with the app running through the SDK. It can also over-count when a
React Native version lists more than one debugger page for one app. One Metro serving several
devices legitimately gives more than one.

Change:

- Remove the Apps column from the table (columns: Port, Project, Status, actions).
- In the detail pane, replace "Apps connected" with "Devices": the names of the devices whose
  app loaded its bundle from this Metro (for example "Pixel 9 Pro · Android 16"), not a count.
- Source it from SDK runtimes, not debugger pages. A project can have two Metros (8081 and 8082),
  so the SDK must report where its bundle came from (the dev server script URL) when it
  connects. First check whether the SDK hello / runtime metadata already carries it; if not, add
  it to the SDK (development only, bounded, validated in the protocol schema) and match by
  loopback port in the agent. Android with adb reverse reports a loopback URL; keep that in mind
  for matching. Unknown origin: show the device under no Metro rather than guessing.
- Tests: unit tests for matching (two Metros in one project, unknown origin, several devices on
  one Metro); update the Metro smoke and the docs.

---

# Follow-up brief 2: Connect after BKB-146, fixture SDK refresh, toolbar segment, table rows, detail header

Approved by the owner on 2026-11-25. Start after BKB-151 is committed. Same branch
`metro-cli-config`, same rules (AGENTS.md, DESIGN.md, antislop `during`, 80-line functions,
English, no Claude attribution, one commit per task, no push, no PR). Append this brief to
docs/METRO-CLI-CONFIG-PLAN.md and add BKB-152 to BKB-155 to TODO.md.
Order: BKB-152 first (it blocks device testing), then 153, 154, 155.

## BKB-152: Connect fails after BKB-146 ("The app did not connect to BKB")

Found by the owner on the Pixel 9 Pro emulator with fixtures/rn-070:

- `fixtures/rn-070/bkb.config.json` still has the old shape with
  `"endpoint": "ws://127.0.0.1:64130"`. The desktop now listens on 8347 (checked with lsof);
  nothing listens on 64130.
- BKB-146's TODO note says an earlier-shape file is rewritten on Connect. It is not: the Connect
  path (`metroProcess` in `packages/agent/src/index.ts` around line 280) only writes the file
  when no Metro port is known, and rn-070 already has `metro.port: 8082`.
- The fixtures' installed `@bkbdev/core` is the old tarball, which requires `connection.endpoint`,
  so even a rewritten file without endpoint would still not connect.

Fix:

- `readPairingState` reports an older-shape file, or one whose endpoint differs from the current
  listener, as a new status `outdated`; Connect / Start Metro rewrite such a file before
  starting Metro. Unit test this exact case (old file with an existing `metro.port`).
- Correct the BKB-146 TODO note. Update `bkb.example.json` in the three fixtures to the new shape.
- Fixture SDK refresh. Keep the packed tarballs (owner asked about `workspace:`; answer: fixtures
  are npm projects outside the pnpm workspace on Node 14/16/22, npm 6 has no workspaces, and
  symlinks break Metro on RN 0.62/0.70; fixtures/README.md already says to install a packed SDK).
  The real problem is staleness: the version stays 0.1.0, so a plain `npm install` keeps the old
  copy. Add one root script, e.g. `pnpm fixtures:sdk`, that builds and packs every `@bkbdev/*`
  package, then in each fixture runs `npm install <tgz>` (core and the plugins it lists) under the
  fixture's `.nvmrc` Node so the lockfile integrity updates, and prints the installed version.
  Document it in fixtures/README.md. Run it.
- Verify Connect end to end on the emulator with rn-070 (Metro start, app opens, SDK runtime
  connects, Console shows logs). Report exactly what ran.

## BKB-153: SegmentedControl height in toolbars

`ui/SegmentedControl` is always compact 32px (`ui/primitives.css` around line 593) while the
toolbar search, selects and Clear are 36px. Add `size: 'compact' | 'default'`; the React Query
toolbar uses `default`, the device panel Interact | Inspect stays `compact`. Screenshot check.

## BKB-154: whole-row selection in every table, one selected marker

Problem: only the `TableAction` button in one cell selects a row (in Zustand only the Store
cell); and a selected row shows two accent markers because both `tr[data-selected]` and the
button's `.ui-row.selected` draw an inset left marker. Same pattern in every TableAction table:
Network, AsyncStorage, Images, Assets, Re-renders, Zustand, React Query, Metro.

Fix in the primitive, once:

- `SelectableTableRow` in `ui/DataTable.tsx` replaces the hand-written `<tr data-selected>` in
  each consumer. The whole row is clickable, with row hover and a pointer cursor.
- The selected marker and background are drawn only on the row; a `TableAction` inside a table
  no longer draws its own.
- Keyboard stays on the button in the row (Tab, Enter, accessible name, test hooks preserved).
- Clicks on other buttons in the row (Metro actions, ActionMenu) and text-selection drags do
  not select the row.
- Tests: row click on any cell selects, one marker, inner button does not select, keyboard.

## BKB-155: one detail header for every list/detail tool

Today Console and AsyncStorage use `DetailPanel` (bar: lead left, actions right, ✕). Zustand,
React Query, Network, Images, Re-renders, Assets/Explorer and Metro use the default
"Close details" text button from `ui/InspectionPane.tsx` (around line 126) with the title below.

Design (the owner rejected joining facts with " · "; never use that separator here):

```
rename  ×3                               [</> Jump to code]  [✕]
─────────────────────────────────────────────────────────────────
Store        cart
Time         09:58:13.935
Created in   src/cart-store.ts:7:22
─────────────────────────────────────────────────────────────────
What changed
```

React Query: title `["todos", 1]` + Success badge; facts Client, Observers, Updated, Created in;
then Refetch / Invalidate and Data. Metro: title `Port 8081` + status badge, no Jump to code;
facts Project, Started by, Endpoint (with Copy), Process (PID and command). Network: title like
`GET 200`; facts URL, Duration, Time. Images, AsyncStorage, Re-renders, Assets follow the same
pattern with their own primary name and facts.

Rules:

- Bar: one primary identity on the left in mono semibold, matching the same column in the table;
  status as a `StatusBadge` beside it, not joined text. Actions right, ✕ last.
- "Open in editor" in plugin details becomes **Jump to code**, same icon and label as Console.
  One Jump to code in the bar; disabled with the reason in a tooltip when the location is unknown.
- Facts: label/value rows in two aligned columns; label secondary normal text; value mono for
  technical data (paths, times, ports), regular text for names; all selectable.
- "Created in" replaces "where the store is created".
- Long paths truncate from the start so file name and line stay visible
  (`…/src/cart-store.ts:7:22`); full path in the tooltip and accessible name.
- Narrow pane: ✕ becomes Back in the same bar; focus and scroll restoration as today.
- Facts sit right under the bar in plugin and Metro details (their content is long: diffs,
  trees). Console keeps its facts in the footer (short payloads), but uses the same primitive.

Code:

- New primitive `ui/DetailFacts.tsx` moved from Console's `detail-meta` recipe in
  `LogEventDetail.tsx` (Console is the first consumer); `metro-facts` in `MetroDetail.tsx` and
  all plugin details use it.
- `DetailPanel` becomes the only owner of the detail header; remove the default "Close details"
  button from `InspectionPane` and migrate Zustand, React Query, Network, Images, Re-renders,
  Assets/Explorer and Metro.
- Console's Device fact currently reads "Pixel 9 Pro · Android 16": split it into two facts,
  Device and OS (owner approved).
- Zustand "What changed" (ValueDiff in the narrow detail) scrolls horizontally and wraps
  "Changed" under the field name: make it fit the detail width without horizontal scroll, the
  change kind on the same line as the field (owner approved tidying it).
- Update DESIGN.md (Zustand and React Query wording "Open in editor" -> "Jump to code", the
  detail header recipe, primitive list) and docs/PLUGINS.md where it names the button.
- Tests and the desktop smokes that click "Close details" or "Open in editor" updated;
  screenshots of every migrated detail in both themes and a narrow pane.

---

## BKB-156 (owner feedback on BKB-150, queued right after BKB-152)

The icon-only Stop reads as a checkbox (an outlined square). Change:

1. Stop becomes a compact (32px) outlined danger button with icon plus label "Stop"; the stop
   glyph is a solid filled small rounded square, not an outline (fill support in `ui/Icon` for
   that glyph only if needed).
2. Reconnect, the primary action of a saved endpoint, gets the same shape: compact outlined
   secondary button with the refresh icon and the label "Reconnect".
3. The ⋯ menu trigger becomes a compact outlined icon button (bordered, 32px square) so it
   matches the buttons beside it.
4. Force stop stays the labelled red button.
   Rows stay one line at 36px; the actions column is widened just enough for the labelled button
   plus ⋯, right-aligned. Keep aria-labels with the port, the tooltip and the danger hover. Update
   the Metro smoke and screenshots in both themes.

## Correction to BKB-155 (owner, same day)

Keep Console's Device fact exactly as it is ("Pixel 9 Pro · Android 16"); do NOT split it into
Device and OS. The sentence about splitting it in the BKB-155 section above is withdrawn.

---

## BKB-157: repair the desktop smokes and close the real-app gaps (owner, after BKB-156)

Commit a570a7e (`yalc:publish`) is the owner's own change and stays as it is.

1. Fix `pnpm test:network-desktop`, `test:storage-desktop`, `test:images-desktop` and
   `test:renders-desktop`: find the real failure in each (the `createLogger` SDK-config shape in
   those scripts predates BKB-146, plus later drift); fix the scripts, not the product, unless a
   real product bug shows up, and then say so.
2. Run them and `pnpm test:desktop`; extend them to cover BKB-154 (whole-row click, one marker)
   and BKB-155 (shared detail header, Jump to code wording, narrow Back to the tool) for Network,
   AsyncStorage, Images, Re-renders, Assets/Asset Explorer and Console; screenshots in both themes.
3. Add the Metro Reconnect row button and Force stop to the Metro smoke if it can be done without a
   device.
   Do not start a second BKB desktop that touches `fixtures/rn-070/bkb.config.json` or port 8347
   while the owner's app runs; the owner tests Connect on the emulator. Record BKB-157 in TODO.md
   and this plan; one commit; report exactly what passed and what still fails.

---

## BKB-158: make the branch green (owner, after BKB-157)

Fix the remaining failures and sweep every non-device check. (1) `test:collectors-desktop`: find
when the Console detail stopped rendering an SDK table and fix the product if it is a regression.
(2) `test:registry-desktop` and `test:context-desktop`: rewrite them for the current rule that a
project keeps one runtime (commit cf5c95c), keeping what they guard. (3) `test:sdk` has failed
since BKB-138: find the cause. (4) One final pass of every non-device check after one build; a
product bug gets a fix and a test; device probes are listed as not run. Never start a desktop
instance that touches `fixtures/rn-070/bkb.config.json` or port 8347 while the owner's app runs.
Then merge `metro-cli-config` into `main` with `--ff-only` (stop and report if that is not
possible), stay on `main`, no push, no PR.

### Results of the final pass

| Check                                                                                        | Result                           |
| -------------------------------------------------------------------------------------------- | -------------------------------- |
| format:check (Prettier)                                                                      | pass                             |
| lint (ESLint with the 80-line rule, dependency-cruiser on 598 modules, native syntax checks) | pass                             |
| typecheck (8 projects)                                                                       | pass                             |
| test (unit, vitest)                                                                          | pass: 120 files, 623 tests       |
| build                                                                                        | pass                             |
| test:sdk                                                                                     | pass (was failing since BKB-138) |
| test:release-noop                                                                            | pass (rn-070, expo-058)          |
| test:fixture-babel, test:inspector-babel, test:wrap-babel, test:images-babel                 | pass                             |
| test:probe-contracts, test:assets-contracts, test:collector-contracts, test:inspector-expo   | pass                             |
| test:assets-fixtures, test:asset-explorer-fixtures                                           | pass                             |
| test:core-setup                                                                              | pass (three fixtures)            |
| test:react-renderers                                                                         | pass (16.11.0, 17.0.2, 18.3.1)   |
| test:expo-prebuild                                                                           | pass (no device needed)          |
| test:cli-node14 (new: the built CLI on Node 14.21.3 against copies of the three fixtures)    | pass                             |
| test:desktop                                                                                 | pass                             |
| test:assets-desktop, test:asset-explorer-desktop                                             | pass                             |
| test:storage-desktop, test:images-desktop, test:network-desktop, test:renders-desktop        | pass                             |
| test:collectors-desktop                                                                      | pass (was failing)               |
| test:registry-desktop, test:context-desktop                                                  | pass (were failing)              |
| test:refresh-desktop, test:pairing-desktop, test:source-console-desktop                      | pass                             |
| test:metro-page-desktop, test:zustand-desktop, test:react-query-desktop                      | pass                             |

Not run (they need a device, an emulator or a simulator): test:inspector, test:native, test:storage-native, test:images-native, test:collectors-native, test:refresh-native, test:simulator-binding (and simulator:build), test:sdk-native, test:network-native, test:renders-native, test:plugins-native, test:native-phone, test:preview-desktop, test:element-inspector, test:inspector-editor, test:inspector-acceptance.
