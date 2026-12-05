# Implementation validation

Note (decision 0011, 2026-12-06): the Images tab and `@bkbdev/core/images*` described below were
removed. This record keeps the history. See [decision 0011](decisions/0011-network-images-replace-images-tab.md).

Scope revision: all profiling is excluded from current delivery. React/CPU/heap,
native-memory and energy observations below are historical evidence, not active
features or acceptance gates. The replacement tools are specified in
[DEVELOPMENT-TOOLS.md](DEVELOPMENT-TOOLS.md). Assets now has artifact/UI evidence;
Images, Storage and Re-renders have no runtime evidence yet.

Recorded on 2026-11-18. S0/S1 are implemented; S2 has Android execution evidence and
open acceptance gates. BKB is not a completed Radon-equivalent debugger or a
verified continuous RN support range.

## Application behavior

Electron launches a separate utility-process agent through validated IPC. The
renderer is sandboxed, has no Node integration, and uses local assets/Geist fonts.
Project roots are canonicalized. Workspaces have independent pairing tokens and
SDK events are routed by authenticated workspace/runtime, independently of UI selection.

Generic SDK logs, channels, tables and spans use bounded loopback WebSockets,
acknowledgments and reconnect. Capture is redacted, deduplicated and bounded in
memory. An ACK confirms in-memory acceptance, not durability. Project setup persists;
captured events do not survive agent shutdown.

The desktop includes project/device/runtime selection, searchable log details,
pause-view, copy, connection setup and themes. Metro console attachment now
normalizes same-port loopback aliases, selects one reloadable target per legacy
engine, and sends the registered Origin required by current Expo. Device discovery
does not establish production runtime-to-native-process binding.

## Executed checks

Formatting, typed lint/import boundaries, Java and JS function-length policy,
TypeScript checks, 43 tests across 15 files, the production build, packed SDK checks,
and the expanded Electron smoke test passed locally. Hosted CI has not run.

- SDK artifact: ES2015 parsing, disabled behavior without touching WebSocket/payloads,
  actual packed installation, and an independent TypeScript 3.8.3 consumer.
- Electron: real utility-process agent and SDK delivery, two-project switching,
  logs/details/filter/pause/copy, setup clipboard, error dismissal, themes,
  local fonts, minimum 14px text, 960px layout and renderer isolation.
- Metro integration: real HTTP/WebSocket fixture, Origin propagation, one reloadable
  attachment, console delivery to the right workspace and disconnect cleanup.
- Native: three isolated Android fixtures with actual button input, SDK log/table/span
  delivery, React Profiler commits, reload identity, process checks and capture.
- Expo CNG: repeated prebuild preserves app/native configuration and opt-in
  inspector Babel/source inputs.

Source navigation preferences now include global editor selection (presets/custom
CLI), configurable mouse/key bindings, an independent keyboard alternative, a
recording/test area, private atomic persistence and restore defaults. The Electron
smoke verifies remapping, reserved-key rejection, custom editor arguments, reload
persistence and reset. Unit tests cover exact modifiers, platform defaults, ordered
saves across store instances and corrupt/invalid settings. A separate Android captured-frame probe now verifies real native hit-testing and
editor execution; production inspector wiring remains pending. See [settings behavior](SOURCE-NAVIGATION.md).

See the root README for commands. Native tests are explicit optional jobs because
they require installed fixture dependencies, built APKs, device tooling and a selected
device. Handwritten fixture JavaScript now receives root lint/function checks;
generated native projects/vendor code remain excluded. Historical formatters and
native build JDKs stay separate from the desktop toolchain.

## Environment and runtime observations

| Component           | Observed environment                                                      |
| ------------------- | ------------------------------------------------------------------------- |
| Host                | macOS 15.6, Apple silicon                                                 |
| Desktop             | Node 22.17.0, pnpm 10.27.0, Electron 45.3.3                               |
| Java policy checker | Zulu JDK 17                                                               |
| Apple tooling       | Xcode 16.4; iOS 18.5 simulator runtime; Instruments templates inventoried |
| Android device      | Android 16/API 36 arm64 emulator, 4 KiB pages                             |
| Legacy JSC          | RN 0.62.3 / React 16.11.0 / Node 14.21.3                                  |
| Transitional Hermes | RN 0.70.15 / React 18.1.0 / Node 16.20.2                                  |
| Current Expo native | Expo 58.0.26 / RN 0.88.1 / React 19.3.0 / Node 22.17.0                    |

[The S2 report](S2-FEASIBILITY.md) explains native build changes, resolved Metro
failures, debugger/CPU/heap limits, and remaining work. The previous RN 0.62 Babel
blocker is resolved: its Symbol fallback prematurely stopped traversal. Native
Symbol support and real-transform ES2015 output are checked.

The [feature manifest](../compatibility/verification.json) records each successful
configuration, artifact/source/lock checksums and raw evidence location. Inventory
rows continue to represent full support targets, not blanket verified support.
Raw logs, screenshots, results and CPU artifacts remain local under `.bkb-local`.
Physical identifiers and personal device names are omitted from tracked findings.

## Android inspector execution evidence

The repeatable S2 captured-frame route passed on Paper and Fabric. Each run checks
native selection, expected JSX opening-element location, mismatched runtime rejection,
outside-point rejection, changed geometry rejection, new nonce after reload, and
four real VS Code commands through default/remapped mouse, keyboard, and action routes.

- Paper: `.bkb-local/evidence/rn-070/1794983446164/result.json`.
- Expo/Fabric: `.bkb-local/evidence/expo-058/1794983578407/result.json`.
- External editor UI: `.bkb-local/evidence/expo-058/1794983224903/editor-ui.json`
  and `editor-vscode.jpg`; the targeted window showed the Expo fixture and Ln 7, Col 7.
- Preview images: `inspector-electron.png` within each successful run.
- Source plugin: `pnpm test:inspector-babel` passed both actual Babel pipelines,
  including production and dependency exclusion.
- Expo: repeated prebuild preserved 12 checked configuration/source files; the
  Android debug APK was rebuilt afterward successfully.

The original probe startup failed because Playwright's debugger flags occupied a
positional argument used as a filesystem path. The harness now passes an explicit
absolute data directory through the environment and exits on startup errors. The
final native/Electron runs above used the corrected startup.

## Remaining active gates

Production device/app/process binding, iOS application/preview execution, native log
collectors, temporary-history Clear/quotas, LAN pairing and complete inspector/network panels
remain open. Assets has the S7 artifact/UI evidence below. Images, read-only Storage
and Re-renders are planned and have no runtime evidence yet. RN 0.62 remote inspector/render transport remains a gap.
A screenshot alone does not establish live preview or on-device render highlighting.

Historical React/CPU/heap/native-memory/energy captures remain evidence only and
create no profiling acceptance gate. BKB-061 has removed their requirements from
default probe execution. No signed/notarized installer or SDK release has been published.

## S3 connection checkpoint

Development is restricted to the three owner-approved fixture projects. RN 0.62
SDK/runtime/native regression passed again; its initial warm launch timed out and
the subsequent cold launch passed. The harness now cold-starts owned fixtures.
The final run with the integrated cold-start harness and updated agent is recorded
at `.bkb-local/evidence/rn-062/1794993462023/result.json`.
This does not establish remote inspection on JSC.

The [connection implementation](CONNECTIONS.md) adds saved offline endpoints,
Reconnect/Forget and Metro filtering. Real two-server tests cover same-project
worktrees, identical runtime page IDs, endpoint aliases, reconnect generations,
reported context resets, late discovery, removal, private persistence, failed-save
rollback, response bounds and redirects. Electron smoke covers the controls,
reload persistence, unavailable selection, minimum font size and narrow layout.
Native device binding remains unverified.

## Export removal and design specification update

User-facing log export was removed from Logs, DesktopApi, preload and privileged
IPC. The current workspace checks pass all 43 tests, and Electron smoke confirms
that neither the Export logs button nor exportLogs bridge member exists. Copy
remains available. Temporary bounded history is the active plan; Clear remains
BKB-024 work, and cross-restart history persistence is excluded.

## Sticker implementation and current-view validation

The Electron renderer now implements Hallmark Sticker Sheet/Vinyl for Logs,
Connections and Preferences. Sofia Sans and Bowlby One SC Latin/Latin Extended
subsets are pinned, licensed and loaded locally; Geist Mono remains the technical
font. Font SHA-256 hashes and WOFF2 signatures match the provenance manifest.

Actual consumers use shared Button/IconButton, Field/TextField/SelectField,
ActionGroup/Stack, PanelHeader/PanelSection, StatusBadge and SelectableRow primitives.
ESLint rejects raw button/input/select/label elements in feature TSX. Common
control insets compensate for border thickness; no feature owns a padding variant.
TanStack Virtual 3.14.26 measures wrapped event rows and observes resize.

`pnpm test:desktop` passes with additional real Electron checks:

- Logs, Connections and Preferences controls at 960, 1280 and 1440 widths: shared
  horizontal/vertical insets, field alignment and no root horizontal overflow.
- Real font-face loading, including Latin Extended; minimum rendered text 14px.
- System theme updates while Logs is open, plus reduced-motion styles.
- Preferences control/badge text contrast in both themes: minimum measured ratio
  5.17:1; token-pair calculations are separate evidence.
- Enabled/disabled primary action dimensions remain 191.25 × 48 CSS px in the
  tested case. Keyboard Tab navigation produces a 2px focus outline/2px offset.
- Compact menu opens, closes with Escape and returns focus to its trigger.
- 120 alternating short/wrapped SDK log events: the end of the list is reachable,
  only 13 rows are mounted in the sampled viewport, and measured rows do not
  overlap or clip their content. Selection retains runtime-scoped event identity.
- Actual Electron zoom factor 2: controls fit horizontally, and the source-settings
  Save action can be scrolled inside the Preferences viewport. Native capture waits
  for paint; Playwright's screenshot crop is not used as zoom evidence.

Local results: `.bkb-local/evidence/sticker-layout.json`, `desktop-smoke.json`,
`sticker-wrapped-logs.png`, `sticker-200-percent.png` and refreshed
`desktop-light.png`, `desktop-dark.png`, `desktop-960.png` screenshots.
These are developer validation artifacts, not a user-facing diagnostic export.

Hallmark static app/playful review reports zero failures, reflex findings or
warnings. Its renderer does not render the TSX/Electron application directly;
no Hallmark render pass is claimed. The screenshots and geometry checks above
come from the actual packaged local renderer under Electron.

This validates existing views and sampled states, not every possible string,
future tool table, native preview coordinate or device configuration. The production
inspector and four replacement tools remain separate acceptance work. Native fixture
tests were not repeated for this renderer-only change; the three-fixture limit stays.

## Profiling cleanup and SDK connection ownership

BKB-061 is implemented. The three fixture App.js entries no longer mount React
Profiler or emit render durations. The native scenario waits for the scoped SDK
button event plus log/table/span-start/span-end delivery, preserving the single
span-settlement assertion. CDP checks inspect runtime identity and release their
object group without CPU recording or heap queries. Native capture retains PID,
UID/start-tick validation, logcat and screenshot, without meminfo or energy output.

Successful native results now identify probe contract version 2. The recorder
rejects old-format inputs and writes only active observations. Replacing an older
fixture entry archives it in `historicalConfigurations`; previous source hashes,
observations and evidence files remain historical. No CPU artifact is generated.
The existing compatibility manifest was not rewritten during this cleanup.

The current workspace suite passes 45 tests across 15 files. Three additional
`test:probe-contracts` checks exercise real WebSocket request traffic, native
collection through a controlled command runner (including PID reuse rejection),
and recording/archive/input rejection in a temporary workspace. This suite runs
after build in `pnpm check` and the configured CI job; hosted CI remains unverified.

All three revised App.js entries passed their installed development and production
Babel pipelines. RN 0.62's real Metro transformer and RN 0.70/Expo inspector source
metadata checks also pass. These are compilation/contract checks: no new native
execution is claimed for the revised fixture sources, and no fixtures were added.

SDK connections now have a single owning socket per workspace/runtime slot. A valid
replacement closes the old socket; stale batches cannot publish, and the old close
cannot disconnect the new target. Batch authorization also rejects a removed and
recreated workspace registration even if its workspace ID is reused. Real socket
regression tests cover these paths alongside existing distinct-worktree pairing.
Runtime nonces survive transport reconnect; generic SDK APIs and their wire format
are unchanged. SDK app metadata still does not prove a device or OS process binding.
See [identity evidence](CONNECTIONS.md#identity-evidence-and-device-binding).

## Internal diagnostic contracts checkpoint

BKB-062 adds `@bkb/protocol/diagnostics`: independent version-1 schemas for all four
new tools, scope/provider/capture identities, capability coverage and bounded
commands, replies, cancellation and runtime events. The existing SDK transport and
DesktopApi are unchanged; no diagnostic command is accepted by them yet.

The full check passes 70 tests across 18 files, plus the three probe-contract checks,
formatting, lint/import boundaries, 80-line policy, strict TypeScript and build.
The 25 new tests cover all four command/reply paths, UTF-8 frame/preview bounds,
nesting, unknown fields/versions/operations, privacy states, capability availability,
request leases/cancellation, generation/capture ownership, baseline reset, artifact
basis/ownership, image load identity and read-only Storage result correlation.
A provider consumer also compiles under TypeScript 3.8 with ES2015 libraries only;
this validates its source interface, not a published integration/package-resolution path.

Pure correlation helpers reject replies for cancelled/settled/expired requests,
wrong workspace/runtime/provider/capture or unrelated result keys. Active capture
events have a separate lifetime from the start-request acknowledgement deadline.
The helpers require the future dispatcher to supply its authoritative request/capture
state and atomically settle results; no stateful queue/replay enforcement or registry
integration is claimed from these contract tests.

Assets scopes use immutable artifact/build/digest identity without a device. Runtime
scopes require a runtime generation, and enabling an overlay requires a binding
reference that the future agent must verify. Redacted previews cannot carry hidden
text, but producer/bridge redaction and safe snapshotting still require implementation.
There is no collector, artifact analysis, real image/storage capture, observed render
count, on-device box or new native verification in this checkpoint. Exactly the same
three fixture projects remain; no native run or additional fixture was scheduled.

## S7 Assets delivery checkpoint

BKB-063 through BKB-068 are implemented for workspace-owned artifacts. The desktop
has an Assets view with manifest import, CLI preview/generation, byte summaries,
module/package/asset ranking, search and bounded pages, detail/source navigation,
compatible comparisons, signed/added/removed deltas and snapshot forgetting.
Inventory coverage distinguishes CLI output, a declared manifest list and absent
inventory. Unknown asset bytes remain unavailable. UI controls/table geometry use
the existing Sticker tokens and shared primitives.

The ownership service checks the current project registration before publishing or
querying snapshots. Workers bound map parsing/compression and are terminated before
cancellation resolves. Generation uses shell-free argument arrays and an owned
process group, stopping inherited children on cancellation. Temporary build files
are removed; imports are never modified. Snapshots remain in memory within count
and byte quotas. No device/runtime binding or profiling/export endpoint was added.

Validation passes 84 unit/integration tests in 22 files, plus three probe-contract
and three Assets process/worker-contract tests, lint/import boundaries, 80-line
policy, strict TypeScript and production build. Process tests prove scoped worker
publication, cross-worktree rejection, replacement/removal, directory cleanup and
cancellation of a stubborn CLI/child while an independent control process survives.
Unit tests cover Unicode byte accounting, flat/indexed maps, checksum/filename/range
mismatches, escaping symlinks, duplicate files, comparison bases/configuration,
paging, monorepo source roots and stale source/editor argument handling.

`pnpm test:assets-desktop` passes real Electron import/generation, Node command
preview, configured editor execution, 55-entry paging/search, valid and rejected
comparisons, cancellation, retained unavailable selections, both themes, 14px text,
960/1280/1440 alignment, contained scrolling and 200% Electron zoom. A shared hidden
caption/legend positioning fix removes an unintended outer document scrollbar.
`BKB_DATA_DIR` isolates both application state and the Chromium profile, including
zoom and local preferences. Running the Assets smoke before the existing desktop
smoke passes without transferring zoom or settings between sessions. The existing
desktop smoke and SDK artifact checks also pass.
Local evidence: `assets-desktop.json`, `assets-light.png`, `assets-dark.png`,
`assets-960.png`, `assets-200-percent.png` under `.bkb-local/evidence`.

The final three-fixture run is `.bkb-local/evidence/assets-s7/1795014401581`.
Each fixture produced baseline and changed production Android JS bundles using its
pinned Node toolchain, then restored original App/configuration hashes. Validated
module growth, copied file bytes, variants, duplicate hashes and added/removed
asset deltas are recorded in `compatibility/assets-verification.json`:

| Fixture                  | Bundle bytes | Map bytes | Asset bytes | Included files | Mapped sources |
| ------------------------ | -----------: | --------: | ----------: | -------------: | -------------: |
| RN 0.70.15               |      741,291 | 3,330,729 |       1,690 |              4 |            389 |
| Expo 58.0.26 / RN 0.88.1 |      966,263 | 4,522,656 |       1,316 |              2 |            592 |
| RN 0.62.3                |      742,229 | 3,273,202 |       1,942 |              6 |            430 |

These are artifact tests, not a new native app/device run. Expo's hash-based export
already deduplicated repeated references. Source-map allocation remains approximate,
with unattributed bytes exposed. Direct Atlas/RAM import, bytecode-specific module
parsing, iOS artifacts and other version combinations remain unverified/unsupported
as detailed in [ASSETS.md](ASSETS.md). No fixtures beyond the approved three were added.

## S8 Images delivery checkpoint

BKB-069 through BKB-073 are implemented for optional RN Image/ImageBackground and
Expo Image development capture. Provider registration, authenticated runtime scope,
start/stop acknowledgements, deadlines/cancellation, sequence ordering/gaps, bounded
history and JS heartbeat are implemented specifically for Images. The generic native
binding/capability registry and Storage/Re-renders dispatch remain open.

The three approved native configurations pass local assets, remote success/error,
repeated loads, source-switch reuse, lists, unmount-before-completion, callback/ref
preservation, independent controlled HTTP request counts and reload isolation:

| Fixture                           | Providers                                      |  Loads | Successful / failed / incomplete | Observed cache |
| --------------------------------- | ---------------------------------------------- | -----: | -------------------------------- | -------------- |
| RN 0.70.15 / Hermes / Paper       | RN Image + ImageBackground                     |     12 | 9 / 1 / 2                        | Unavailable    |
| Expo 58.0.26 / RN 0.88.1 / Fabric | RN Image + ImageBackground; Expo Image 58.0.18 | 12 + 2 | 9 / 1 / 2; 2 / 0 / 0             | Expo disk      |
| RN 0.62.3 / JSC / Paper           | RN Image + ImageBackground                     |     12 | 9 / 1 / 2                        | Unavailable    |

Each tracked repeated remote source and its plain control produced one HTTP request
for two loads. Four distinct list sources each produced one request. No extra image
fetch was made for a desktop thumbnail. All original started/succeeded/error/end
callbacks were preserved; an end callback is not assumed when the native provider
does not deliver it. Refs reached the original native component. RN Android progress
can be normalized to 10000/10000 and is deliberately omitted from byte measurements.
Expo progress reported actual callback byte values and its repeated load reported disk
cache. No RN cache, encoded-byte, cancellation or display-dimension claim was added.

Final evidence is under `.bkb-local/evidence/images-s8`: RN 0.70 run `1795019213954`,
Expo run `1795019248646`, RN 0.62 run `1795019275808`.
[images-verification.json](../compatibility/images-verification.json) records exact
APK, SDK, scenario, application/lockfile and agent hashes, pinned toolchains, verified
process identity, callback/load counts and restored-configuration checks. Historical
compatibility evidence and approved fixture count remain unchanged. Expo's native
APK was rebuilt with its pinned image module; no profiling operation ran.

The Electron acceptance test covers 55 real SDK observations, 50-row paging, search,
retained repeated-load ranking, details, bounded inline PNG display, configured editor
execution, clear and stop-on-navigation, both themes, 14px minimums, contained scrolling,
960/1440 layouts and 200% zoom. Screenshots and `images-desktop.json` are under
`.bkb-local/evidence`. Unit/integration tests cover one-time settlement, stale sources,
source descriptor mutation, callback exceptions/arguments/refs, disabled isolation,
provider/worktree/runtime/capture ownership, replay, cancellation deadlines, capacity,
event gaps and history quotas. SDK JS parses as ES2015 and the packed core Images
entry compiles under TypeScript 3.8.3 without React or Zod dependencies.

The native runs cover Android API 36 / arm64 emulator configurations only. RN's other
minors, iOS, physical-device background behavior and other Expo Image generations
remain unverified. Callback-only source-generation ambiguity, URI-label grouping and
trailing-drop visibility limitations are explicit in [IMAGES.md](IMAGES.md).

## Desktop alignment plan and header checkpoint (2026-11-19)

The owner-approved workflow revision is recorded in [DESKTOP-DX.md](DESKTOP-DX.md)
and decision 0003. S7/S8 remain verified baselines; new alignment tasks have separate
unchecked IDs, with a gate before S9. Planned Console combines Runtime/Metro/SDK
sources, Native Logs remains separate, and development Refresh has a configurable
shortcut and explicit reload scope. Those product changes are specifications,
not new collector/UI implementation evidence.

BKB-088 removes the header subtitle and its unused nested-span CSS; the brand slot
now reads BKB alone. Sticker styling remains in place. Targeted ESLint, strict
TypeScript, production build, formatting, local plan links and the existing Electron
desktop smoke pass. The smoke verifies logs/SDK delivery, both themes/fonts, renderer
isolation, configurable source shortcuts/editor preferences and persisted settings.
No additional fixture, profiling, Console rename or Refresh implementation was added
in this planning/header update.

## Shared inspection and guided setup checkpoint (2026-11-19)

BKB-089 and BKB-090 are implemented. Console replaces the Logs navigation label.
Console, the existing Assets bundle analyzer and Images use the same InspectionPane
with pointer/keyboard resize, 35–65% bounds, container-based narrow Back navigation,
and focus/scroll restoration. Presentation caches contain bounded filters, selection
IDs and geometry in memory, never diagnostic payload history. Assets waits for its
asynchronous page before restoring scroll. Virtual Console rows wait for layout
before focus is returned. Missing retained data gets an explicit unavailable state.

Connections now explains independent optional SDK, Metro runtime and Images paths,
provides copyable development-only logging/RN/Expo integration examples, and displays
actual connection identities and coverage. Unbound device/process/Metro identity is
visible. The app does not merge connections by names. Workspace selectors remember
their own Metro/device/runtime context, disambiguate duplicate project names by root,
and preserve unavailable selections. Removing a selected workspace requires an
explicit replacement even when one other workspace remains.

Verification:

- `pnpm check`: formatting, ESLint including the 80-line rule, dependency boundaries,
  native syntax policy, strict TypeScript, 101 tests in 27 files, production build,
  three probe contracts and three asset contracts passed.
- `pnpm test:desktop`: real Electron/SDK event delivery, drag and keyboard divider
  bounds, virtualized Back focus, restored filter/detail/scroll/width, guided setup,
  copied examples, per-workspace selectors and selected-project removal passed.
  Existing themes, loaded fonts, control geometry/contrast, renderer isolation,
  remappable editor/source preferences and 200% zoom checks passed.
- `pnpm test:assets-desktop`: existing generation/import/comparison/source/cancel
  checks plus restored page, selected row/detail and scroll passed. Build command
  configuration and executable selection are deliberately re-established after
  navigating away; cached inspection state does not authorize process execution.
- `pnpm test:images-desktop`: existing capture/editor/layout checks plus restored
  search/order/selection and narrow Back passed. Navigation still stops capture.
  The preview input is a checked-in Expo fixture PNG, independent of installed
  native fixture dependencies.

Local reports are `desktop-smoke.json`, `sticker-layout.json`, `assets-desktop.json`
and `images-desktop.json` under `.bkb-local/evidence`. Screenshots include
`inspection-narrow-details.png`, `assets-light.png`, `assets-dark.png`,
`assets-200-percent.png`, `images-light-1440.png`, `images-dark-960.png` and
`images-200-percent.png`. Wide and narrow screenshots were visually inspected.

Delivery gate:

- Hard Gate PASS: Electron checks cover real actions, visible error/empty states,
  keyboard focus, contrast, both themes, 14px minimum text and contained 200% zoom.
- Purpose Gate PASS: DESIGN.md records the shared gutter/divider geometry and
  disclosure rationale; existing fonts, palette and assets remain in use.
- Liveliness PASS: the existing ENERGY 2 / RHYTHM 2 / MOTION 1 direction remains,
  with paper/ink surfaces, pink actions and lime selection visible in screenshots.
- Craftsmanship PASS: shared primitives own spacing; compiler/lint/test/build and
  the three Electron acceptance flows pass without renderer errors.

This checkpoint adds no collector, native binding, automatic Images integration,
Asset Explorer, Refresh, profiling or fixture. BKB-033 remains open for Metro process
ingestion and remaining Console controls/details. BKB-091–BKB-098 and S3 ownership
work remain separate; the three native compatibility proofs were not rerun for this
renderer-only change.

## BKB-091 Asset Explorer inventory checkpoint (2026-11-19)

The inventory backend is implemented independently of S7 artifact reports. Version-1
graph/runtime schemas require their own ownership fields. Electron's validated IPC
bridge exposes state, explicit collection, generation-scoped paging, cancellation
and forgetting through the local agent. Inventories are not included in every log
snapshot; pages are requested on demand.

The Metro adapter queries an explicitly registered loopback endpoint and selected
entry/platform. A generation identifies the capture, not an independently verified
Metro process. Paths are untrusted hints; no file contents or preview URLs are read.
Runtime metadata registration is optional through `@bkb/core/assets`, using separate
authenticated SDK ownership, ordered acknowledgements and heartbeat cleanup.
Registration is not proof of display/use. Bytes remain unavailable and reported
scales/dimensions are not recomputed measurements. Previews/UI remain BKB-092/BKB-093.

`pnpm check` passes: formatting, ESLint/80-line policy, dependency boundaries,
native syntax policy, strict TypeScript, 111 tests in 29 files, production build,
three probe contracts and three artifact contracts. New tests exercise graph paging,
workspace ownership, stale generations, malformed/oversized/duplicate inventories,
traversal/non-loopback rejection, no-follow redirects, concurrent request bounds,
endpoint cancellation, workspace removal/re-pairing, retained inventory eviction,
runtime updates/reloads, SDK delivery/backpressure, disabled isolation and capacity
failure. `pnpm test:sdk` passes ES2015 parsing and packed TypeScript 3.8.3 consumption
of the public Assets subpath alongside existing logging and Images entries.

`pnpm test:desktop` passes real Electron preload/IPC/agent inventory collection and
paging, optional SDK registration, endpoint forgetting and disconnect visibility,
plus existing setup, selection, keyboard/focus, contrast, theme, font, source-editor
and 200% zoom checks. `pnpm test:images-desktop` passes after sharing the SDK heartbeat
implementation; its Images wire message names and existing capture lifecycle remain
compatible. Local reports include `desktop-smoke.json` (`assetExplorerBridge: true`)
and `images-desktop.json` under `.bkb-local/evidence`.

`pnpm test:asset-explorer-fixtures` passes the three approved Metro/Node combinations:
RN 0.70.15 / Metro 0.72.4 / Node 16.20.2; Expo 58.0.26 / RN 0.88.1 / Metro 0.87.1 /
Node 22.17.0; RN 0.62.3 / Metro 0.59.0 / Node 14.21.3. Each uses a temporary entry
importing the public `@bkb/core/assets` package subpath, a referenced PNG with 1x/2x
variants and an unreferenced PNG. The graph contains one logical asset with both
variants and excludes the unreferenced file. A development bundle request confirms
public SDK resolution/transformation, including the legacy subpath package.
All temporary sources/packages and owned CLIs are removed, with original fixture
source/configuration hashes preserved.

Final local evidence: `.bkb-local/evidence/asset-explorer/1795061036025`.
[asset-explorer-verification.json](../compatibility/asset-explorer-verification.json)
records exact source/SDK hashes, versions, reported dimensions, original/restored
configuration hashes and per-fixture evidence paths. This run starts no native app,
profiler or Expo Go workflow and verifies no additional RN minor or iOS behavior.

Delivery gate:

- Hard Gate PASS: strict validated IPC/wire schemas, bounded input/state and stale
  owner rejection pass; Electron actions, focus, contrast/themes and zoom regressions
  pass without renderer errors. No new UI control or visual asset was added.
- Purpose Gate PASS: inventory has one contract owner and two explicit sources;
  file/preview authority is deferred to its own work item, with no invented byte total.
- Liveliness PASS: existing Sticker ENERGY 2 / RHYTHM 2 / MOTION 1 styling remains;
  the Electron theme/layout acceptance flow passes.
- Craftsmanship PASS: canonical bounds, small first-class operations, at-most-80-line
  functions, compiler/lint/build, SDK packaging and real fixture graph checks pass.

## S9 read-only Storage and shared select checkpoint (2026-11-19)

BKB-074 through BKB-078 are implemented. The owner explicitly prioritized S9 before
the remaining alignment tickets; their unchecked status remains unchanged.
[STORAGE.md](STORAGE.md) documents setup, the public SDK interface and exact bounds.
Optional provider/namespace registration, legacy/modern AsyncStorage readers,
authenticated scoped reads, opaque listing/key IDs, deadlines, cancellation,
pre-transport redaction, disposal and late-result rejection are implemented.
The desktop uses shared primitives for provider selection, retained-key search,
50-key UI pages, on-demand values, raw/JSON display, refresh, missing/error/privacy
states and guarded copy. No write/delete/clear/export operation is exposed.

Focused integration coverage consists of four Storage tests, one Electron workflow
and one native scenario reused across the three fixtures. `pnpm check` passes:
115 tests in 30 files, strict TypeScript, ESLint/80-line policy, dependency boundaries,
native syntax policy, production build and six probe/artifact contracts.
`pnpm test:sdk` verifies the Storage subpath's ES2015 syntax and packed TypeScript
3.8.3 declarations without adding a React/native dependency to the generic SDK.

Native Android acceptance passes on the existing API 36 / arm64 emulator:

| Fixture                                        | AsyncStorage | Native evidence run      |
| ---------------------------------------------- | ------------ | ------------------------ |
| RN 0.70.15 / React 18.1 / Hermes               | 1.17.11      | `rn-070/1795066392595`   |
| Expo 58.0.26 / RN 0.88.1 / React 19.3 / Hermes | 2.2.0        | `expo-058/1795066428953` |
| RN 0.62.3 / React 16.11 / JSC                  | 1.17.11      | `rn-062/1795066448805`   |

Evidence lives under `.bkb-local/evidence/storage-s9`.
[storage-verification.json](../compatibility/storage-verification.json) records
the exact source, SDK, scenario, APK and restored fixture configuration hashes.
Each run seeds 1,005 real native keys, checks the 1,000-key enumeration limit,
JSON/Unicode/large/redacted values, project-provider failure/cancellation, an invalid
target, application-side mutation/deletion and runtime reload isolation. An app-side
audit before reload checks every seeded value and observes two native read batches,
with no unexpected writes. Test keys are cleaned, providers disposed and source,
package/lockfile/Babel/Metro/app configuration hashes restored after the scenario.

All APKs were rebuilt with the pinned AsyncStorage native dependency. A first RN 0.62
incremental build omitted its React Native JNI libraries; cleaning only that app's
build outputs restored packaging. The final successful APK hash is recorded above.
No library source patch, RN version change, new fixture or Expo Go build was used.
The modern `getMany` interface is adapter-tested; it has no extra native-version claim.
iOS, physical devices and the remaining RN minor range are still unverified.

`pnpm test:storage-desktop` covers one real Electron SDK/agent/UI flow: no values read
before selection, page/search, raw text preservation, JSON presentation, permitted
copy, changed/missing values, truncated/redacted copy guards, exact-runtime selection,
Back/focus, both themes, 14px text and contained 960/1440 layouts plus 200% zoom.
Local screenshots/reports are `storage-desktop.json`, `storage-light-1440.png`,
`storage-dark-960.png` and `storage-200-percent.png` under `.bkb-local/evidence`.
Wide/narrow screenshots were visually inspected.

The owner's select-chevron correction is applied once in SelectField. Native select
semantics, handlers and refs remain intact. A non-interactive 16px chevron frame has
a 16px trailing inset and 48px reserved text space. Listboxes keep native rendering;
forced-colour mode restores the platform arrow. Electron geometry checks measure
the inset, centre alignment and text reserve. Adding Storage also required a compact
navigation viewport fallback so Preferences remains reachable at 200% zoom.
Existing desktop, Assets and Images acceptance flows verify shared-consumer regressions.

Delivery gate:

- Hard Gate PASS: compiler/lint/build, scoped/cancelled/privacy reads, native audits,
  real Electron actions, keyboard Back, both themes, minimum text and zoom pass.
- Purpose Gate PASS: shared select geometry corrects the reported padding defect;
  provider coverage and incomplete/native-enumeration costs are visible.
- Liveliness PASS: Sticker's ENERGY 2 / RHYTHM 2 / MOTION 1 direction, fonts and
  palette remain; reviewed screenshots retain the existing selection/action identity.
- Craftsmanship PASS: reusable primitives own geometry, public readers expose no
  mutation path, four focused Storage tests and real fixture/UI acceptance pass.

## Asset Explorer delivery: BKB-092 and BKB-093

Asset Explorer is now the primary Assets mode. Explicit Metro graph collection and
bounded authorized file measurement produce visual tiles and variant details. The
browser supports name/path search, kind and known/unavailable size filters, known-size
and duplicate ordering, 50-item pages, source-file navigation and bounded session
presentation state. Runtime registration stays metadata-only; artifact metadata is a
labelled fallback. Bundle Analysis retains the S7 import/generation/comparison flow.

`pnpm check` passes 118 tests in 31 files, strict TypeScript, formatting, typed lint,
80-line functions, dependency boundaries, build and six process/probe contract tests.
Three focused new tests cover real HTTP graph-to-file measurement, generation and
ownership checks, duplicate identity, changed files, path/symlink/monorepo authority,
and bounded raster/OpenType metadata parsing. No predefined logging/storage adapter,
profiling, user diagnostic export or persistent history was added.

`pnpm test:asset-explorer-fixtures` passes in the three existing Android-entry Metro
fixtures: RN 0.70.15, Expo 58.0.26/RN 0.88.1 and RN 0.62.3. It measures two referenced
variants, checks hashes/bytes/header dimensions/duplicates, rejects old generations,
excludes an unreferenced asset and bundles the optional SDK subpath. Source/configuration
hashes are restored. Evidence is `.bkb-local/evidence/asset-explorer-files/1795069831203`;
[file verification](../compatibility/asset-explorer-files-verification.json) records
versions and hashes separately from the historical BKB-091 proof. No native device or
iOS run is implied, and this does not establish support for every RN minor.

`pnpm test:asset-explorer-desktop` passes one real Electron flow through collection,
measurement, paging/restoration, filters/order, PNG and decoded FontFace previews,
changed-file rejection, active SVG refusal, configured editor arguments, forgotten
selection, keyboard Back/focus and select geometry. Light/dark screenshots and a
200% zoom check retain at least 14px text without horizontal document overflow.
Preview placeholders have their own canvas text colour so selected-row colours cannot
make them unreadable in dark mode; rendered contrast is checked in both themes.
Screenshots/reports are under `.bkb-local/evidence/asset-explorer-desktop` and were
visually inspected. The image grid, selected details and unavailable preview all use
shared primitives and spacing tokens.

`pnpm test:assets-desktop`, `pnpm test:desktop`, `pnpm test:images-desktop` and
`pnpm test:storage-desktop` pass retained-consumer acceptance. The Assets flow also
checks the artifact-only fallback and return to Bundle Analysis. Binary assets use
the configured editor command only after receipt validation; ordinary module/element
source navigation retains its existing regular-text/line/content checks.

Delivery gate:

- Hard Gate PASS: scoped file authorization and active-content refusal tests pass;
  Electron actions, keyboard/focus, contrast, themes, 14px text and zoom are checked.
- Purpose Gate PASS: previews make asset identification possible, source-file sizes
  and observed coverage stay explicit, and S7 keeps its independent artifact basis.
- Liveliness PASS: the existing Sticker ENERGY 2 / RHYTHM 2 / MOTION 1 direction,
  typography, selected-row accent and spacing recipes remain in the reviewed screens.
- Craftsmanship PASS: shared Field/SelectField/SelectableRow/InspectionPane primitives,
  80-line functions, three focused integration tests and retained-consumer flows pass.

## Assets workflow simplification and separate Bundle Analysis

This owner-requested revision supersedes the manual inventory picker, Collect/Measure
steps and Assets mode selector described in the initial BKB-092/BKB-093 delivery.
Assets now opens the selected development Metro bundle directly, automatically discovers
its referenced assets and measures authorized files. The normal screen contains the
list, search/kind/size/order controls, details and Refresh assets. Entry/platform
controls are collapsed under Bundle settings. With multiple registered Metro servers,
the global selector must identify one; bundles are never silently combined. A single
registered server can be used without an additional selection.

Bundle Analysis has its own sidebar/menu destination, preserving artifact import,
command preview/generation, module/package attribution estimates and compatible
snapshot comparisons. The owner deferred its product review until the complete feature
set is built. Artifact inventories remain in that destination; runtime SDK registries
remain backend metadata rather than additional sources in the Assets screen.

`pnpm check` passes 119 tests in 31 files plus build/process contracts, strict types,
lint, dependency boundaries and the 80-line function policy. A focused entry-resolution
test checks default/custom RN entries, configured Expo entry and traversal rejection
without evaluating entry code. Expo's virtual bundle URL returned 404 for `.assets`;
the implemented default resolves the project's actual main through the installed
module resolver, sharing the existing Expo entry resolution with build generation.
Unsupported/non-local entry resolution remains an actionable error, not guessed data.

`pnpm test:asset-explorer-fixtures` passes the same three existing fixtures, including
automatic default entry detection and real development graph queries in RN 0.70.15,
Expo 58.0.26/RN 0.88.1 and RN 0.62.3. It also retains the variant bytes/hash/dimension,
duplicate, SDK subpath and stale-generation checks. Original source/configuration
hashes are restored. Evidence is `.bkb-local/evidence/asset-explorer-files/1795079291283`;
[automatic entry verification](../compatibility/asset-discovery-verification.json)
records the current sources, exact entries and versions. No new native/iOS/full-range
claim is made.

`pnpm test:asset-explorer-desktop` passes automatic discovery/measurement, cached return
from another tool, hidden advanced settings and custom entry overrides, explicit
multi-Metro isolation, HTTP failure and Refresh recovery, measured paging/filtering,
image/font previews, SVG refusal, changed-file rejection and editor navigation.
Both themes, select geometry, rendered contrast, 14px minimums, keyboard Back/focus
and 200% zoom pass. Updated grid/details screenshots under
`.bkb-local/evidence/asset-explorer-desktop` were visually inspected. Bundle Analysis
navigation and import controls are checked separately from Assets.

`pnpm test:assets-desktop` passes the retained artifact workflow directly through its
new menu, including generation/comparison/source/paging/cancellation and layout.
`pnpm test:desktop` passes shared navigation, fonts/themes, source shortcuts/editor
preferences, SDK delivery and renderer isolation. No profiling, user diagnostic export,
new compatibility fixture or predefined adapter was added.

Delivery gate:

- Hard Gate PASS: 119 tests and contracts pass; actual Electron discovery, refresh/error
  recovery, menu navigation, keyboard/focus, contrast, themes, 14px text and zoom pass.
- Purpose Gate PASS: normal Assets browsing exposes bundle files immediately; entry
  overrides are optional, and Bundle Analysis retains its independent artifact purpose.
- Liveliness PASS: inspected light/dark grid/details retain the existing Sticker
  ENERGY 2 / RHYTHM 2 / MOTION 1 direction, typography, accent and spacing tokens.
- Craftsmanship PASS: shared primitives and the existing authorized-file backend are
  reused; scope isolation, cached return and retained build workflows are exercised.

## Automatic Images: BKB-094 through BKB-096; BKB-097 audit progress

The optional `@bkb/core/images/babel` plugin transforms development application JSX
for imported RN Image/ImageBackground and Expo Image. One
`installAutomaticImages` registration before the first render supplies the shared
provider connection and optional public PixelRatio value. Existing imports/static
APIs, app callbacks/return values/exceptions and refs remain on the public callback
path. No React render/DevTools/native-private hooks are replaced. Source metadata
points to the transformed application JSX. Production and dependency files are
excluded; dynamic require/createElement, re-export aliases, dependency components
and prefetch retain the explicit-wrapper fallback. Late installation does not force
native image remounts or invent capture of existing mounts.

The SDK observes public onLayout dimensions before a load finishes, forwards the
application callback unchanged and reports optional app-supplied device scale.
Natural/display/DPR coverage requires all three observed values. Unknown data stays
unavailable. Images now shows safe provided thumbnails beside the source in each
row, plus existing outcomes, retained repeated-load and callback-duration ranking.
Details include logical display size, app-reported DPR and resolution coverage.
No image URL is fetched solely to supply a preview, and no profiling was added.

`pnpm check` passes 120 tests in 31 files, strict types/lint/80-line functions,
dependency rules, build and six process/probe contracts. One focused automatic
wrapper test extends existing callback/ref/layout tests. `pnpm test:images-babel`
executes transformed code with each fixture's installed Babel and checks named/
namespace imports, shadowing, static APIs and production/dependency exclusion.
`pnpm test:sdk` passed ES2015 parsing, packed installation and TypeScript 3.8.3
consumer declarations. The automatic entry keeps React external and optional for
SDK consumers that do not import image integration.

One successful native scenario per approved fixture verifies the automatic path:

| Fixture                                                    | Native evidence run      |
| ---------------------------------------------------------- | ------------------------ |
| RN 0.70.15 / React 18.1 / Hermes                           | `rn-070/1795080697358`   |
| Expo 58.0.26 / RN 0.88.1 / React 19.3 / expo-image 58.0.18 | `expo-058/1795080728405` |
| RN 0.62.3 / React 16.11 / JSC                              | `rn-062/1795080844929`   |

Evidence is under `.bkb-local/evidence/images-automatic`.
[images-automatic-verification.json](../compatibility/images-automatic-verification.json)
records current SDK/Babel/source hashes, APK/engine versions, callback observations,
HTTP counts and restored app/package/lock/Babel/Metro/scenario hashes. Native refs,
callbacks, local/remote success, failures, source replacement/unmount, list mounts,
Expo cache data and post-reload identity isolation pass. Plain createElement controls
remain uninstrumented and issue the same HTTP request count as tracked JSX. Known
remote images report 28 × 28, matching the HTTP server's actual PNG header; observed
layout is 24 × 24 at app-reported DPR 3. No extra native dependency or APK rebuild was
needed for this JS integration. Other RN minors, iOS, physical devices, other Expo
Image generations and Expo Go are not established by these runs.

An initial native run exposed a shared Babel identifier-node bug; cloning each
reference fixed emitted bindings and an executable transform assertion covers it.
The first lower-bound probe had no plugin because its Babel config lacked a plugins
array; setup now handles both shapes. The successful runs above are the evidence,
not those failed attempts. Existing configuration is restored after every attempt.

`pnpm test:images-desktop` passes SDK/agent/Electron delivery, safe thumbnails,
layout/DPR details, source editor, paging/search/ranking, capture cleanup, keyboard
Back/focus, both themes, 14px minimum and 200% zoom. Visual review caught compressed
headers when a fifth preview column was added; the thumbnail now shares the source
cell using the shared media-label spacing recipe. Updated `images-detail.png`,
light/dark and zoom screenshots under `.bkb-local/evidence` were visually inspected.
`pnpm test:desktop` and `pnpm test:asset-explorer-desktop` pass the relevant existing
navigation/SDK/Console and automatic Assets flows. Checks were reused instead of
adding a second integration framework or extra compatibility fixtures.

Historical status after the Images pass: BKB-097 was **partially verified and open**. Images/Assets, Metro/context
routing, callback/HTTP parity, retention, reload isolation and UI acceptance have
scoped evidence. Console excludes native-source events and Native Logs remains a
separate planned collector; CLI output ingestion, product native collection and
verified native process binding still belong to BKB-031/BKB-032 and S3 prerequisites.
The absence of those collectors is not treated as successful end-to-end coverage.
BKB-098's app Refresh and remappable shortcut were not added to this scope.

Delivery gate for the shipped Images changes:

- Hard Gate PASS: 120 tests/contracts, real transformed/native callback paths, source
  bounds, Electron actions, keyboard, themes, 14px text and zoom are checked.
- Purpose Gate PASS: automatic JSX setup removes per-component import replacement;
  thumbnails and observed layout/scale aid inspection while unsupported paths stay explicit.
- Liveliness PASS: reviewed Images screens retain Sticker ENERGY 2 / RHYTHM 2 /
  MOTION 1, existing typefaces, selection accent, paper/ink themes and shared spacing.
- Craftsmanship PASS: public callback wrappers and shared table/detail primitives are
  reused; exact three-fixture input restoration and request parity are recorded.

## BKB-097 collector completion

BKB-097 is now closed for exactly the existing Android RN 0.62.3, RN 0.70.15 and
Expo 58/RN 0.88.1 development fixtures. This combines the preceding Assets/Images
acceptance with the new collector evidence in
[the verification manifest](../compatibility/native-logs-verification.json).
It does not declare iOS runtime verification, all RN minors, full terminal capture,
product Refresh or the remaining S3/S4 backlog complete.

Each fixture proves an SDK challenge in the selected native PID, application UID,
executable, process birth and boot identity, captures only the selected process,
excludes challenge markers, receives real Metro bundle errors and revokes capture
after runtime replacement. App, Metro, Babel, pairing, package and lock inputs match
their pre-probe hashes after cleanup. The checked agent and installed SDK checksums
are recorded. No APK rebuild or additional fixture was needed.

Logcat timestamp padding was found on the actual emulator and is covered by the
parser regression. Native WebSockets can survive JS reload: active captures now
challenge the SDK every two seconds and expire unanswered proofs after seven seconds
plus polling/tool latency. A dedicated test covers that failure mode. The RN 0.62
probe uses its package-scoped development reload receiver because Metro can report
no connected message client. This test mechanism does not implement BKB-098.

`pnpm check` passes formatting, lint/dependencies/80-line policy, strict types,
125 tests in 32 files, build and focused collector/asset/probe contracts. The SDK
artifact check passes ES2015 parsing, disabled isolation, installation and TS 3.8
compatibility. Existing desktop and Images Electron checks pass. The collector
Electron check exercises source/channel filters, SDK table/span details, copy,
keyboard, pause/resume, Clear and Native Logs empty/capability states. It checks both
themes at 960/1440 widths, text at least 14px, rendered control contrast, shared
select geometry and 200% zoom. Updated screenshots were visually inspected.

A duplicate Refresh devices control in Connections was removed; Connections uses
its existing device-list action and Native Logs keeps its local refresh action.
A bound device label resolves the proven device rather than an unrelated selection.

Delivery gate for this collector pass:

- Hard Gate PASS: real three-fixture process and Metro capture, 125 tests/contracts,
  Electron interactions, keyboard, contrast, layout and zoom checks provide evidence.
- Purpose Gate PASS: explicit file attachment preserves external Metro ownership;
  source/channel filters and table/span views expose diagnostic origin and structure.
- Liveliness PASS: reviewed screenshots retain Sticker ENERGY 2 / RHYTHM 2 / MOTION 1,
  the existing paper/ink themes, typefaces, selection accent and shared spacing.
- Craftsmanship PASS: shared list/detail, fields, buttons and scope predicate are reused;
  exact fixture restoration, bounded streams and runtime expiry are verified. Simulator
  and physical iOS limitations are visible, without fabricated coverage claims.

## BKB-098 Refresh

BKB-098 is closed. The [Refresh manifest](../compatibility/refresh-verification.json)
records three successful Android fixture runs using the checked agent and installed
SDK artifact. Each enabled SDK callback invokes public RN DevSettings.reload,
a replacement runtime pairs with a new ID, the old target is rejected, and a selected
Metro broadcast is sent. Temporary setup, entry, pairing, Metro/Babel and dependency
inputs are restored to their original hashes. No APK rebuild was required.

`pnpm check` passes 130 tests in 33 files plus lint/dependencies/80-line checks,
strict types, build and focused contracts. The packed SDK passes ES2015 parsing,
disabled isolation and TypeScript 3.8 declarations. Focused tests cover SDK duplicate
commands, exact runtime generations, callback failures, scope selection, shortcut
conflicts and a Metro registration replaced while its connection is pending.

`pnpm test:refresh-desktop` checks the visible button, consumed runtime capability,
replacement selection, recorder conflicts, saving, the remapped native key action,
no action from the old shortcut and no shell navigation. Playwright key injection
bypasses Electron before-input-event; the test uses native Electron input for the
application shortcut and renderer keys for the recorder. Existing desktop settings
and source-navigation smoke checks also pass.

Visual review at 1440/960 widths and 200% zoom found that status text inside the
header consumed too much height. Status now has its own content row and uses short
messages. Refresh and Connect buttons align with select inputs, rather than their
label/control groups; a geometry assertion verifies the shared baseline. Both themes,
control contrast and shared chevron insets are checked. Sticker fonts and 14px minimum
text are preserved.

The SDK callback must be registered before another module first creates the same
logger. The fixture probe uses an entry import for that ordering. Community CLI
broadcasts do not universally echo an acknowledgement, so sent status deliberately
claims only a successful transport write. Successful runtime invocation consumes its
old capability, even if a native socket survives JS replacement. Native iOS, every
RN minor, Expo Go and cache/process restart commands are not claimed.

Delivery gate:

- Hard Gate PASS: three real runtime replacements, 130 tests/contracts, Electron
  button/recorder/native keys, contrast, both themes, narrow layout and zoom checked.
- Purpose Gate PASS: explicit runtime versus broadcast scope prevents accidental
  broad reload; status distinguishes send/invocation from completed client reload.
- Liveliness PASS: existing Sticker ENERGY 2 / RHYTHM 2 / MOTION 1, fonts, accent,
  paper/ink themes and spacing remain intact in visually inspected screenshots.
- Craftsmanship PASS: the shared recorder, settings store, buttons and schemas are
  reused; commands are bounded, obsolete scopes are rejected and fixture inputs restored.

## BKB-020 identity and capability registry

BKB-020 is closed for the registry contracts/projection. The agent derives typed
workspace/project, configured Metro, device, connection-local application, runtime
and verified process-generation identities from existing owners. Snapshot target
capabilities and Connections summaries/details use the same projection. No new
mutable registry, persistent diagnostic history or native platform support was added.

`pnpm check` passes formatting, lint/dependency boundaries/80-line checks, strict
types, 136 tests in 34 files, build and focused contracts. Six identity tests cover
worktrees and generation separation, missing/current native proof, device loss,
process birth changes, provider disposal, disconnected capabilities, graph/version
rejection and authenticated SDK metadata/event routing. Real socket tests reject
unsupported capability versions and explicitly declared Expo Go before registration.

`pnpm test:registry-desktop` passes version and reported environment display,
keyboard disclosure, capability tables and disconnect revocation. Both themes,
960/1440 widths, 14px text, rendered control contrast, select geometry and 200% zoom
pass. Screenshots under `.bkb-local/evidence/registry-*` were visually inspected.
Existing Refresh and desktop source-navigation/settings flows pass. Obsolete desktop
assertions claiming that collectors were pending were updated to the implemented
registry coverage. The SDK artifact check passes ES2015 output, disabled isolation,
packed installation and TS 3.8 declarations.

Runtime metadata is explicitly SDK-declared. Legacy connections keep null negotiation
metadata, and unknown CDP application IDs remain unknown. Configured Metro identity
does not attest a server process. Native relationships require the current binding
session and peer plus connected device; OS validation remains the collector's job.
These checks do not add iOS native proof or verify more RN minors. No new native
fixture run was needed for this schema/projection/UI change. The local SDK package
and its archive integrity were synchronized in the three existing fixtures without
changing their pinned native dependencies.

Delivery gate:

- Hard Gate PASS: six focused identity/socket tests, the full 136-test check and
  Electron disclosure/disconnect/theme/contrast/geometry/zoom checks provide evidence.
- Purpose Gate PASS: per-runtime capabilities replace stale setup prose and keep
  configured/declarative identities distinct from verified native ownership.
- Liveliness PASS: inspected Connections screens retain Sticker ENERGY 2 / RHYTHM 2 /
  MOTION 1, the existing fonts, paper/ink themes and selection accent.
- Craftsmanship PASS: shared Disclosure, DataTable and StatusBadge primitives are
  reused; registry projections share one capability source and provider disposal revokes it.

## BKB-022 Simulator binding and BKB-032 Unified Logging

The iOS Simulator path is now verified using the existing RN 0.70.15 Hermes/Paper
fixture on iOS 18.5, Xcode 16.4 (16F6), arm64 and CocoaPods 1.17.0. Its debug app was
built and installed with com.bkbhermes and Metro port 8088. Flipper is disabled in
this fixture's iOS Podfile; Pods integrated the existing native project and lockfile.
No extra fixture or BKB in-app native module was introduced.

The live probe proves the SDK nonce in the installed app PID, preserves native log
timestamp/level, excludes reserved markers, and verifies stop/start. An SDK-triggered
JS reload keeps the native process but expires its previous runtime binding. Native
restart gets another birth identity and can be reverified. Shutting down the selected
Simulator revokes the final binding. Orca's accessibility tree confirms the RN fixture
screen. Temporary App/index/pairing inputs are restored exactly and agent/helper
checksums are recorded in the Simulator verification manifest.

The host helper uses public libproc APIs, checks the current user UID and records
microsecond start time and executable. It replaces the former second-resolution ps
identity. It compiles with warnings as errors; Swift compiler AST ranges check the
80-line function/closure rule. The parser preserves Unified Logging event time and
Default/Info/Debug/Error/Fault levels; RN JavaScript relay output is labelled explicitly.
Coverage remains limited: stdout/stderr and OSLog private values are not recovered.

`pnpm check` passes 138 tests in 35 files, strict types, lint/dependency boundaries,
Java/native checks, build and focused contracts. Two added Simulator tests cover
ambiguous PID lookup, wrong executable, microsecond PID-birth replacement, invalid
UDID and log timestamp/severity/PID filtering. Existing desktop and Native Logs UI
checks pass, preserving themes, 14px text, zoom and select geometry. Same-name device
options show IDs, and Connections lists IDs for manual resolution.

BKB-022 and BKB-032 are closed for the scoped Android/Simulator implementation.
Other RN/iOS configurations, physical iOS, signed/released packaging and preview/source
inspection are separate work. No support claim is inferred for all RN minors.

Delivery gate:

- Hard Gate PASS: real Simulator build/nonce/log/reload/restart/shutdown proof, 138
  tests/contracts, compiler/type checks and affected Electron interaction/layout checks.
- Purpose Gate PASS: high-resolution process identity rejects reuse; explicit device
  IDs and ambiguous-process errors keep manual selection tied to proven ownership.
- Liveliness PASS: existing Sticker ENERGY 2 / RHYTHM 2 / MOTION 1, reusable controls,
  fonts and paper/ink themes are retained in the affected desktop smoke checks.
- Craftsmanship PASS: the existing native lifecycle and registry are reused; helper
  buffers/arguments are bounded, temporary fixture input is restored and Simulator
  helpers stop on shutdown. Unified Logging and platform limits remain explicit.

## BKB-023 pairing and connection lifecycle

The scoped pairing implementation includes a stable private loopback port, separate
15-minute LAN leases per workspace/application ID, selected private IPv4 listeners,
shared runtime ownership and a connection generation per socket handshake. LAN
traffic is explicitly described as unencrypted, with no TLS/server identity claim.
Stop/Replace/expiry/interface loss revoke authorization; sessions are not persisted.
Declared Expo Go is rejected. SDK transient reconnects retain the runtime nonce;
obsolete socket callbacks are ignored and policy close 1008 stops retries.

`pnpm check` passes strict types, lint/import boundaries, native function checks,
build and probe/asset/collector contracts, with 145 tests passing in 37 files.
The focused seven-test pairing/session run also passes, including cross-listener
ownership and declared Expo Go rejection. `pnpm test:sdk` passes ES2015 parsing,
packed installation and TypeScript 3.8 declaration checks. The current archive is
synchronized into the three existing fixtures; only SDK lock integrity is updated.
No new native-device compatibility claim follows from that archive synchronization.

`pnpm test:pairing-desktop` passes with a real private host IPv4 listener, agent and
SDK: invalid application ID, keyboard Start, Copy's separate token, SDK log delivery,
Replace revocation, Stop and disabled controls. Light/dark at 960/1440 widths,
rendered contrast, select geometry and 200% zoom pass. Screenshots are recorded at
`.bkb-local/evidence/pairing-{light,dark}-{960,1440}.png`; the light/960 and dark/1440 screens were
visually inspected. This is host LAN evidence, not a physical-device LAN test.

Delivery gate:

- Hard Gate PASS: affected controls have real behavior, validation and pending/disabled
  states; scoped credentials/revocation, reconnect and declared Expo Go tests pass.
  Electron interaction, keyboard, contrast, layout and zoom checks pass.
- Purpose Gate PASS: temporary access requires explicit interface/app selection and
  separate credentials; current status identifies endpoint, application and expiry.
  Shared primitives preserve existing field geometry instead of adding new styling.
- Liveliness PASS: existing Sticker ENERGY 2 / RHYTHM 2 / MOTION 1, paper/ink themes,
  type choices and selection accent remain the design direction. No new assets or
  decorative effects are introduced.
- Craftsmanship PASS: typed protocol and shared authorization avoid per-listener
  ownership forks. Cleanup and leases are bounded; limitations distinguish app
  declarations from native process proof and host evidence from device coverage.

## BKB-024 bounded event routing and retention

Console and Native Logs now share explicit per-workspace quotas (1,000 events /
2 MiB), global quotas (5,000 events / 8 MiB), a 64 KiB sanitized event limit and
30-minute monotonic receive-time expiry. Snapshots expose all retained events and
workspace loss counters. Ownership rejects mismatched workspace/project/runtime;
SDK sequence watermarks survive Clear within a bounded replay window. Clear preserves
other layers/workspaces and Pause no longer pins expired/evicted/cleared events.
Sensitive keys, tags and credential-looking text are redacted before buffering/Copy.

`pnpm check` passes 150 tests in 37 files, strict types, formatting, lint/import/native
function rules, build and probe/asset/collector contracts. Seven store tests cover
workspace/global event and byte quotas, loss accounting, expiry independent of device
time, Clear/replay, redaction, invalid routing, oversized events, workspace purge and
empty restart state. Existing asset contracts cover worker ownership, late results,
cancellation and temporary-output cleanup without adding another integration suite.

The extended `pnpm test:collectors-desktop` passes: five retained events, sanitized
clipboard content, Clear while paused, empty state, filters/table/span, keyboard,
light/dark at 960/1440, rendered contrast, 14px minimum text, select geometry and
200% zoom. Evidence uses the existing collectors screenshots under `.bkb-local/evidence`;
the light/960 image was visually inspected after the change. No native/fixture change
or new runtime compatibility claim is introduced.

Delivery gate:

- Hard Gate PASS: quotas/expiry/ownership and visible loss counts are tested; Pause,
  Clear, Copy and filters have real behavior with keyboard/theme/contrast/zoom checks.
  No export or persistent diagnostic history is added.
- Purpose Gate PASS: the retention note identifies workspace-wide accounting and
  Clear scope explicitly; no decorative treatment or new asset is introduced.
- Liveliness PASS: existing Sticker ENERGY 2 / RHYTHM 2 / MOTION 1, paper/ink palettes,
  type choices and selection accent are preserved.
- Craftsmanship PASS: EventBuffer owns count/byte/age accounting; the protocol shares
  limits with the desktop. A reusable StatusNote owns spacing. Existing artifact
  authorization is retained and its integration contracts pass. Heuristic redaction
  and bounded replay limits are documented without claiming complete secret detection.

## BKB-025 saved context and scoped presentation preferences

Validated versioned preferences restore the selected workspace and per-workspace
Metro/device/runtime choices. Console and Native Logs filters are persisted per
workspace/layer/Metro/device/runtime scope. Missing choices remain explicitly
unavailable; a removed workspace cannot silently select the only remaining project.
Events, Pause, selected event IDs, binding proof, active capture and LAN leases are
excluded. Editor/shortcut/theme preferences retain their existing global behavior.

`pnpm check` passes 154 tests in 38 files, formatting, strict types, lint/import/native
function checks, build and probe/asset/collector contracts. Four added preference
store tests cover round trips, strict field exclusion, corrupt/unsupported/oversized
records, unavailable storage, write failure and bounded settings. A focused repeat
also verifies preserving the latest filter and selected workspace under size pressure.
Existing workspace-context tests now exercise the shared ordered array representation.

`pnpm test:context-desktop` passes two same-name temporary workspaces, three host SDK
runtimes and two Electron launches: runtime/layer filter isolation, workspace switching,
last-window-close/restart, unavailable runtime/channel/device/Metro/project, disabled
Refresh/native actions and empty runtime/capture/log/LAN state after restart. The
application flushes default-session DOMStorage during normal quit, including when
its last window has already closed. Preferences still do not promise crash durability.

The affected collectors smoke verifies filters/table/span, sanitized Copy, Pause,
Clear and retention behavior. Both desktop checks exercise light/dark at 960/1440,
contrast, select geometry and 200% zoom; the collectors check also enforces 14px text.
Evidence is `.bkb-local/evidence/context-{light,dark}-{960,1440}.png` and the existing
collectors screenshots. The light/960 context screen was visually inspected. There
is no new native-device/fixture compatibility claim; BKB-026 retains its routing matrix.

Delivery gate:

- Hard Gate PASS: real selector/filter behavior and shutdown/restart evidence, explicit
  unavailable/error states and unchanged command authorization; no diagnostic persistence
  or export. A missing workspace disables dependent selectors while keeping Project usable.
- Purpose Gate PASS: existing selector options convey availability; the existing StatusNote
  displays restore/save failures. No new navigation, asset or decorative treatment is added.
- Liveliness PASS: existing Sticker ENERGY 2 / RHYTHM 2 / MOTION 1, type choices,
  paper/ink palettes and selection accent remain in the inspected screens.
- Craftsmanship PASS: an allowlisted schema and bounded settings store separate presentation
  from diagnostics. Shared context ordering avoids duplicate retention logic. Existing
  primitives preserve padding/chevrons and keyboard behavior; size/read/write failures are tested.

## BKB-026 automated workspace/device routing matrix

The new host integration case uses real SDK WebSockets and production agent services
with a controlled two-device adapter. Two worktrees share logical project ID, app
name/ID, runtime nonce and PID, while workspace tokens/device IDs remain distinct.
SDK input cannot forge its event owner. Both native streams retain their verified
origins; replacing one socket invalidates only its binding. Same-PID process-birth
replacement drops queued lines. Removing one workspace revokes its SDK/native data
while the other continues capturing. Native/Refresh commands reject cross-workspace
targets without executing a callback.

Two deterministic regressions cover late process validation after target replacement
and simultaneous workspace proofs for one process. NativeService now rechecks current
ownership after the await and immediately before activation, including the registered
target object. Refresh cooldown keys include workspace and operation scope so a
rejected cross-workspace attempt cannot throttle the legitimate owner.

`pnpm check` passes 157 tests in 40 files, formatting, strict types, lint/import/native
function rules, build and probe/asset/collector contracts. The three new cases also
pass as a focused run. Existing Metro, pairing, Storage, Images and process-identity
cases supply the complementary late-response/reconnect/provider/OS-parser coverage;
no duplicate integration suite or new RN fixture is added.

BKB-026 closes the automated routing acceptance matrix. Its device adapter permits
repeatable race/PID injection; it is not a simultaneous physical-device networking
run. Previous Android and RN 0.70/iOS Simulator evidence retains its original scope.
No UI, SDK artifact, native binary or RN compatibility claim changes. Details and
reproduction are in [routing verification](ROUTING-VERIFICATION.md).

Delivery gate:

- Hard Gate PASS: tests exercise real socket authorization and command dispatch,
  deterministic process races, capture loss and cleanup. Build/contracts pass;
  profiling, export and persistent diagnostic history remain excluded.
- Purpose Gate PASS: only demonstrated native ownership races and cross-workspace
  cooldown interference are changed; no interface, navigation or asset is added.
- Liveliness PASS: existing Sticker direction and ENERGY 2 / RHYTHM 2 / MOTION 1
  remain unchanged; this ticket has no visual implementation.
- Craftsmanship PASS: commit-time ownership checks complement preflight checks;
  a single transport/device harness supports the matrix and closes owned streams/
  sockets. Controlled adapter evidence is distinguished from physical-device evidence.

## BKB-027 through BKB-030 generic SDK and console capture

The canonical SDK README now documents configuration identity, first-initialization
semantics, log/channel/table/span behavior, one-time settlement, disabled/connection
states, buffer/drop accounting, limits and disposal. Configuration is snapshotted;
stale disconnect handles cannot remove replacements and stopped channels do not
inspect payloads. Console capture is explicit, has one runtime owner, preserves
original calls/returns/errors, blocks recursive capture and releases owned methods.

Transport capture is bounded to 200 events / 1 MiB serialized UTF-8 with one in-flight
batch. Generic event/batch budgets count bytes, including Unicode. Connection/ACK
waits, retry backoff, stale-socket guards and terminal policy rejection are covered.
Serialization bounds depth/nodes/strings/properties/arrays, marks truncation and avoids
payload accessors. Known sensitive tags are bounded/redacted. A real-socket regression
preserves existing multi-value Unicode Storage replies on the shared diagnostic path.

`pnpm check` passes 166 tests in 42 files, strict types, formatting, lint/import/native
function checks, build and probe/asset/collector contracts. Focused SDK tests exercise
idempotence and configuration snapshots, post-disconnect channels, Unicode queues,
opening timeout, production flags, console ownership/recursion/disposal and Error/
wide-graph serialization. CDP decoding tests preserve severity and false/zero/null
arguments and capture uncaught exceptions. Existing collectors Electron smoke passes
log/table/span, filters, Pause/Clear, sanitized Copy, light/dark, contrast, 14px text,
select geometry and zoom.

`pnpm test:sdk` passes ES2015 ESM/CJS parsing, packed installation and TypeScript 3.8.3
declarations, including the new console API. Packed-CJS VM guards verify enabled=false
and RN **DEV**=false behavior without WebSocket/console/configuration/payload access;
optional Assets/Images/Storage entry points also avoid provider/transport initialization.
This is production-off JavaScript evidence, not release APK execution or zero release
bundle-byte overhead.

The final archive and installed SDK hashes match three successful Android API 36 arm64
fixture runs: RN 0.62.3/JSC/Paper, RN 0.70.15/Hermes/Paper and Expo 58.0.26/RN 0.88.1/
Hermes/Fabric. Each checks one fallback event, logger/capture reuse, table delivery,
one-time span settlement, safe payloads, disabled behavior, console restoration and
stale lifecycle handles. All temporary source/pairing hashes, debug-host preferences
and ADB mappings are restored. Probe-owned Metro processes and the Orca helper stop;
the pre-existing RN 0.70 Metro on 8088 remains running.

Fresh CDP console capture is proven in Expo after fallback disposal. RN 0.62 advertises
no compatible CDP runtime and uses its verified SDK fallback. RN 0.70's existing inspector
session was not claimed as new CDP evidence; its final run explicitly verifies SDK/
fallback only on an isolated bundle port. Unbound CDP/SDK streams are not deduplicated
by text/name; choose one console path. No extra fixture, predefined custom-log adapter,
profiling feature or diagnostic export is added. Evidence and reproduction are in
[SDK logging](SDK-LOGGING.md) and `compatibility/sdk-contract-verification.json`.

Delivery gate:

- Hard Gate PASS: 166 tests/contracts, production-off artifact checks, packed legacy
  typing, three real Android fixture runs and affected Electron behavior checks.
  Failed/limited CDP observations remain explicit rather than counted as successful.
- Purpose Gate PASS: explicit fallback fills the missing debugger-console path;
  generic byte budgets protect app capture while preserving tool-specific reply budgets.
  No new application navigation, visual asset or decorative treatment is introduced.
- Liveliness PASS: existing Sticker ENERGY 2 / RHYTHM 2 / MOTION 1, fonts and paper/ink
  themes remain intact in the collectors smoke. No UI geometry is changed.
- Craftsmanship PASS: shared production guards and serializer/tag helpers avoid
  divergent entry-point rules. Configuration/lifecycle/resource limits are documented,
  ownership-aware cleanup is exercised, and the three final native records match one
  archive/code hash. Physical iOS, release binaries and continuous RN-minor coverage
  remain outside these compatibility claims.

## BKB-034 and BKB-035 Console source navigation and acceptance

Console event details resolve supported retained stack strings through a registered
live Metro map or authorized local source. Source handles carry event/runtime/project
ownership, expire after two minutes and recheck canonical path, registration and
content before invoking the editor. Missing or unsupported locations show reasons.
Global editor defaults and independent project overrides use the existing private,
serialized settings store; global writes preserve concurrent project changes.
Inspector preview/selection remains separate work in S5.

`pnpm check` passes 172 tests in 43 files, strict types, formatting, lint, function
limits, build and probe/asset/collector contracts. Focused cases cover V8/Hermes/Expo
stack syntax, zero-based Metro columns, changed files, cleared events, endpoint
replacement, monorepo shared sources, sibling workspace exclusion and a symbolication
response arriving after Clear. `pnpm test:sdk` passes packed installation, ES2015 and
legacy TypeScript declarations without changing the generic SDK interface.

`pnpm test:source-console-desktop` passes two same-named registered project roots,
real simultaneous SDK connections and controlled HTTP Metro symbolication, project
editor settings through the UI, exact custom editor arguments, middle click,
keyboard activation, source-change refusal and renderer reload without duplicate
or misattributed events. Killing only its own agent replaces stale ready controls
with a disconnected/error state; subsequent IPC fails promptly and disconnected SDK
capture reports bounded queue drops. This is real desktop/transport routing with
controlled host clients, not two simultaneous physical devices or bundle servers.
The collectors desktop smoke also passes Console filters, table/span details,
keyboard, Pause, Clear and Native Logs separation.

A fresh Expo 58.0.26 / RN 0.88.1 / Hermes/Fabric Android run maps an actual Error stack
through its real Metro server to the temporary SDK probe's Error construction at
line 40, column 54. The source launcher records the expected editor arguments;
it does not launch an installed editor application. Fixture inputs, pairing and
ADB mappings restore; owned Metro/app/agent and Orca helper stop, while existing
RN 0.70 Metro PID 31681 on 8088 remains untouched. Earlier RN 0.62/0.70 SDK contract
records remain historical SDK evidence, not fresh verification of this source route.
See [source navigation](SOURCE-NAVIGATION.md) and
[source/Console verification](../compatibility/source-console-verification.json).

Only current live development maps are supported. Source revision fidelity for old
events, offline/production maps, LAN bundle URLs and physical iOS are unverified.
No new fixtures, profiling, export or predefined log adapters are added.

Delivery gate:

- Hard Gate PASS: project checks, packed SDK compatibility, both Electron smoke
  scripts and exact-line Expo Android source resolution pass; coverage limits are explicit.
- Purpose Gate PASS: source actions and project editor settings use existing Console
  details, Preferences and shared controls. No additional tool destination or visual asset.
- Liveliness PASS: Sticker fonts, 14px minimum text and paper/ink themes remain;
  light/dark screenshots at 960/1440px, contrast, select geometry and 200% zoom pass.
- Craftsmanship PASS: parser, symbolicator, ownership checks and editor persistence
  have focused responsibilities; shared launcher and UI primitives avoid parallel
  implementations. Failure, races, cleanup and actionable empty/error states are exercised.

## BKB-036 periodic device preview

The desktop Preview destination now captures the selected Android emulator/ADB device
or Apple Simulator. An existing SDK native-log challenge must establish device/process
binding first. The screen is device-wide; app process proof does not establish current
foreground ownership or crop out other apps. Start, Pause/Resume and Stop are explicit.
Binding details collapse after verification so the image receives the primary space.
No taps, inspector selection or source-navigation actions are attached to the image.

The main process owns one session and one capture/validation job, rejects overlapping
requests and aborts replaced sessions. Scope includes workspace/root/token, target,
runtime generation, binding ID, device and native process identity. Checks before/after
capture reject stale results. Capture commands are shell-free, explicitly device-scoped,
cancellable and capped at eight seconds / 16 MiB. Dimensions are bounded, image decoding
errors stop the session and abandoned sessions expire after 15 seconds. The product
holds no screenshot history or disk recordings. Shared native ID/process validators,
shared ADB reverse restoration and existing controls own the reused behavior.

`pnpm check` passes 177 tests in 44 files, formatting, typed lint, dependency/native
function checks, strict types, build and probe/asset/collector contracts. Five focused
preview cases check explicit device command identity, malformed/oversized-dimension
screens, cross-workspace/unauthorized/replaced runtime rejection, Stop/cancellation,
non-overlap across session replacement, registration changes and lease expiry.

Both `pnpm test:preview-desktop` platform routes pass real Electron/main/preload/agent,
SDK challenge verification and native commands: Expo 58.0.26 / RN 0.88.1 / Hermes/Fabric
on Android API 36 arm64 captures 1280×2856; RN 0.70.15 / Hermes/Paper on iOS 18.5 iPhone
16 Pro Simulator captures 1206×2622. Each verifies multiple sequential frames, decoded
image dimensions, Pause retaining the last image, Resume, Stop clearing the image,
device selection clearing the image, renderer reload revoking an opaque session and
capture refusal after application process termination. They use existing fixture apps;
no fixture version, native module or SDK API is added.

Both themes at 1440/960px pass contrast and select geometry checks; 200% zoom does not
create document overflow. Final Android/light and Simulator/dark screenshots were
visually inspected. Fixture hashes and reverse mappings restore, owned apps/Metros/
Electron stop, Android remains booted and the Simulator returns to its initial shutdown
state. Orca helpers stop. Pre-existing Metro PID 31681 on 8088 remains; the owned servers
on 8089/18088 no longer listen. Early discovery/screenshot-helper probe failures are
not counted as successful evidence.

Physical Android execution, RN 0.62 preview and broader OS/rotation/policy coverage
remain unverified. Frame dimensions preserve image aspect ratio; they do not establish
inspector coordinate transforms. Missing tooling, capture restrictions, disconnected
binding and protected/blank content remain explicit limits. See [Preview](PREVIEW.md)
and [verification record](../compatibility/preview-verification.json).

Delivery gate:

- Hard Gate PASS: project checks and both real Electron/native platform routes pass;
  unsupported and unverified targets remain distinguished from tested configurations.
- Purpose Gate PASS: the Preview destination serves capture/inspection preparation;
  shared controls, disclosure and source/device selectors retain existing spacing ownership.
  No decorative asset, profiling, export or predefined logging adapter is introduced.
- Liveliness PASS: Sticker fonts, paper/ink themes, lime selection and functional
  capture imagery remain. Minimum authored text is 14px; contrast, narrow layouts,
  keyboard-operable actions and enlarged-text geometry use the existing primitives.
- Craftsmanship PASS: capture transport, session ownership, IPC validation and renderer
  lifecycle have focused modules. No frame queue grows, old sessions cannot stop new
  owners, captured stale results are refused, and concrete cleanup evidence is recorded.

## BKB-037 native element inspection

Preview now has an explicit inspect mode. It captures a short-lived frame, maps the
selected image point through measured runtime geometry/native content origin, and
shows the selected view's ancestor hierarchy, read-only props and source metadata.
Choosing a hierarchy entry requests its current details; expired frames disable
selection and require recapture. Preview-to-editor execution remains BKB-038. The
shared Button image variant provides a rectangular image surface, and shared pressed
states identify the selected hierarchy entry with the existing lime recipe.

The optional SDK inspector attaches to the root logger's authenticated connection.
It does not create a second runtime socket or use CDP evaluation. The native module
and root are callback dependencies; development initialization occurs before the
first logger, including loggers initialized by imported modules. The provider uses
modern Paper/Fabric point inspection or RN 0.62's native view-tag lookup. No profiler
recording, Fiber export, props mutation, on-device input forwarding or diagnostic
export is introduced. Babel source metadata now has one owner in the SDK's optional
plugin; the older feasibility harness delegates to it.

`pnpm check` passes 185 tests in 46 files, formatting, typed lint, import/cycle/native
function checks, strict types, build and probe/asset/collector contracts. Eight focused
inspector cases cover authenticated socket delivery, runtime replacement, safe props
and source summaries, legacy lookup, measured coordinate mapping, foreground XML
ownership, cross-entry safe errors, frame expiry, geometry/registration changes,
outside-view results and cancelled preparation. Null/missing selected indices fail
rather than becoming an assumed first hierarchy entry.

Packed SDK checks pass ES2015 ESM/CJS parsing, optional-entry loading, production-off
root/native callback isolation and TypeScript 3.8.3 declarations. The opt-in metadata
plugin retains development-only/dependency exclusion checks in the existing Babel
harness. These are JavaScript/transform checks, not release-binary size guarantees.

Native desktop checks pass the three approved Android fixtures and the existing iOS
Simulator fixture: RN 0.62.3/JSC/Paper, RN 0.70.15/Hermes/Paper, Expo 58.0.26/RN 0.88.1/
Hermes/Fabric, and RN 0.70.15/Hermes on iOS 18.5 Simulator. The checks use actual SDK
native process challenges, native accessibility bounds, Electron image input and live
renderer callbacks. They demonstrate hierarchy/props, choosing an ancestor, and source
metadata identifying the selected JSX Text opening. No editor is launched. Scope is
portrait, mounted fixture roots; arbitrary layouts/rotation/modals and virtualized
lists remain BKB-038/039 acceptance, and physical-device execution remains unverified.

Both themes at 1440/960px pass contrast and select geometry checks. The final layout
uses a shared rectangular image control and visible pressed hierarchy state; these
screenshots were visually inspected. Enlarged-text checks cover the inspector's
reflow as well as the existing Preview checks. Fixture App/index/Babel/pairing hashes,
ADB reverse mappings and RN 0.70 native debug-host preferences restore after probes.
Owned Metro/app/Electron instances and temporary UI Automator files are released;
the pre-existing Metro on 8088 is preserved. Failed early adapter/module/TTY probes
are not counted as successful compatibility evidence.

See [element inspector setup and limits](ELEMENT-INSPECTOR.md) and the verification
record in `compatibility/element-inspector-verification.json`. The native fixture
matrix does not establish every intermediate RN minor or future private renderer API.

Delivery gate:

- Hard Gate PASS: 185 tests/contracts, strict build checks, packed legacy typing/
  production isolation and actual native renderer selection pass within recorded limits.
- Purpose Gate PASS: inspect mode serves native selection/details inside Preview;
  shared Button/disclosure/spacing primitives own control geometry and selected states.
  No new decorative asset, separate inspector navigation item or predefined log adapter.
- Liveliness PASS: Sticker fonts and paper/ink/lime treatments remain; the image
  control's rectangular shape serves screen selection, with visible native button focus
  and a keyboard center action. Authored text retains the 14px minimum and reflows.
- Craftsmanship PASS: native adapters, bounded DTOs, authenticated routing, geometry/
  ownership checks and renderer state have focused modules. Pending operations and
  frame handles are bounded, cancelled or rejected across lifecycle changes; callback
  failures produce explicit errors rather than guessed sources or unhandled app calls.

## BKB-038: Inspector source navigation

The inspector now opens the selected component's source using the existing global
and project-specific editor preferences. It supports default middle-click, remapped
mouse input, the configured keyboard alternative and a visible Open in editor action.
The image maps pointer positions from its rendered bounds; the Console uses the same
input matcher. Shared short-viewport shell reflow allows document scrolling at 200%
zoom instead of leaving the workspace behind the toolbar/footer. No font reduction
or local padding override was added.

The main process retains one opaque source handle. Opening it re-inspects the point
and hierarchy index, rechecks frame/runtime/project ownership and source metadata,
canonical root/file paths, line/column validity and a bounded file-content hash, then
loads current editor preferences. Registered sibling workspace sources are refused;
declared monorepo source roots retain the shared authorization rules. No renderer
path is accepted as permission to launch an editor, and the shared runner uses no shell.

`pnpm check` passes 189 tests in 47 files, formatting, typed lint, import/native
function checks, strict types, build and existing probe/asset/collector contracts.
Four added tests cover current preferences, replaced source/selection, retired handles,
file URLs/spaces, source-root symlinks and declared-monorepo/sibling boundaries.
The affected Console desktop smoke passes with the shared shortcut matcher.

Native Electron checks pass Expo 58/RN 0.88 Android and RN 0.70 iOS Simulator.
Each executes four actual recorder commands with the expected file/line/column:
middle-click, visible action, keyboard at 200% zoom and remapped Alt-click. The first
two use the project editor; removing the override selects the global editor for the
last two. An unmatched middle-click after remapping does not launch the recorder.
This is actual CLI execution, not proof that every installed editor GUI opens.
Both themes, 1440/960px, contrast, select geometry and inspector reflow are checked.
The final Expo inspector screenshots were visually inspected. Fixture inputs restore.
Owned test servers are stopped, temporary inspector XML files are removed, Android
rotation settings restore to 0/auto-rotate enabled, and the Simulator returns to its
initial shutdown state. The pre-existing Metro on 8088 (PID 31681) remains running.

Native orientation acceptance is not closed by these portrait runs. The Simulator's
rotation request did not produce a landscape PNG; the Expo fixture locks portrait.
Android RN 0.70 executed all four editor recorder routes, but its rotation request
also failed to produce a landscape PNG within the assertion timeout. Earlier capture/
UI Automator failures are recorded as failures rather than compatibility proof. BKB-038 stays open for remaining orientation evidence.
RN 0.62 native inspector coverage remains the BKB-037 result; physical-device
execution and broader BKB-039 layout/modal/list cases are not implied. See
`compatibility/inspector-editor-verification.json` for evidence and limits.

Delivery gate for the implemented UI and navigation scope:

- Hard Gate PASS: strict checks and 189 tests pass; actual native editor-recorder
  gestures/actions, keyboard input and visible error/unavailable states have coverage.
  Orientation limitations remain explicit; no unsupported compatibility claim is made.
- Purpose Gate PASS: the shared source action and input matching connect inspected
  components to existing editor preferences. Shared short-viewport reflow keeps the
  workspace reachable at enlarged text sizes; no decorative asset or menu was added.
- Liveliness PASS: existing Sticker direction, fonts, paper/ink palette, lime selected
  hierarchy treatment and shared focus/pressed states remain. Source details use the
  existing technical typography and spacing, with authored UI text at least 14px.
- Craftsmanship PASS: focused navigation/input/state modules share existing primitives
  and editor authorization/execution. Bounded handles and repeated ownership checks
  reject stale selections; failures appear in the inspector. No SDK adapter or native
  module change, profiling feature or export workflow is introduced.

## BKB-038 follow-up: Android orientation and Simulator capture limits

RN 0.70 Android orientation acceptance now passes in
`.bkb-local/evidence/preview/android/1795175204776/result.json`. The test waits for
native selection to finish before requesting rotation. UI Automator restores its
connection's rotation state, so overlapping selection and rotation could undo the
test's request. The test also waits for portrait restoration before recapturing.
It rejects the old portrait source handle, captures a new landscape frame, selects
the target from native accessibility bounds and executes the editor recorder with
`InspectorTarget.js:10:7`. Remaining hierarchy, theme, zoom and preview lifecycle
checks pass, and fixture inputs/device rotation settings restore.

The iOS diagnostic capture in
`.bkb-local/evidence/preview/ios/1795175320044/rotation-simulator.png` establishes a
different limitation: the application did rotate, but `simctl screenshot` retained
a portrait framebuffer containing rotated pixels. Its PNG has no orientation tag.
A fixed-framebuffer capture cannot supply reliable landscape inspector coordinates
from width/height alone. Preparation now rejects that mismatch with a visible
landscape-unavailable explanation before creating an inspection frame. Automatic
iOS landscape support remains BKB-038 work requiring an authoritative native
interface-orientation source and image normalization. No SDK/native-module addition
is included in this change; physical-device coverage is unchanged. The explicit
limitation/recovery check passes in
`.bkb-local/evidence/preview/ios/1795175686847/result.json`: the old source is rejected,
landscape capture reports its limitation, no editor command executes, and portrait
inspection plus preview lifecycle recover. The harness now derives its editor-launched
summary from actual recorder execution; the nested command record is authoritative
for the earlier limitation run.

`pnpm check` passes 190 tests in 47 files, including the new fixed-framebuffer guard,
formatting, typed lint, import/native function checks, strict types, build and all
existing probe/asset/collector contracts. The initial focused run passed 12 inspector
routing/geometry/navigation cases before the guard was added. Failed exploratory
probes are retained as failed evidence, with the final Android pass recorded separately.

Delivery gate for this follow-up:

- Hard Gate PASS: 190 tests and full checks pass; Android orientation executes the
  correct editor arguments. Simulator landscape capability is explicitly limited.
- Purpose Gate PASS: test ordering follows native operation ownership; the capture
  guard prevents offering a frame whose coordinates cannot match the runtime.
- Liveliness PASS: existing Sticker direction, typography and shared alert state
  remain; no visual assets, menus, spacing overrides or smaller text are introduced.
- Craftsmanship PASS: the geometry module owns the bounded capture check, with a
  focused regression test and separate native evidence. The TODO retains the iOS
  normalization work instead of marking unsupported landscape inspection complete.

## BKB-038 completion: Native Simulator orientation

BKB-038 is delivered within recorded coverage. The final iOS run is
`.bkb-local/evidence/preview/ios/1795178895632/result.json`. It passes with six actual
editor-recorder executions: default middle-click, visible Open action, keyboard at
200% zoom, remapped Alt-click and both landscape directions. Project overrides win
until removed, after which the global editor is used. All calls identify the expected
`InspectorTarget.js:10:7` JSX opening. Both portrait-to-landscape and opposite-
landscape frame handles are rejected, even when left/right dimensions are equal.
The test returns to portrait and completes hierarchy/props, both themes, 1440/960px,
contrast/select geometry, zoom/reflow and preview lifecycle checks. The normalized
landscape screenshots were visually inspected and render upright in both directions.
The existing Android landscape pass remains in
`.bkb-local/evidence/preview/android/1795175204776/result.json`.

The optional debug-only BKBInspector pod reads UIKit interface orientation on the
main queue from foreground window scenes, with a legacy application fallback. It
adds no sensor subscription, timer or transport. New SDK geometry includes the optional
orientation; unavailable/malformed native values become bounded errors. A missing pod
preserves legacy portrait behavior and requests native setup for unsupported landscape.
The Objective-C bridge keeps native orientation separate from generic SDK logging.

Inspect mode normalizes fixed-framebuffer PNGs with macOS sips in a child process.
The operation has a four-second timeout, cancellation, bounded tool output and the
existing PNG byte/pixel limits. Private temporary files are removed in finally.
Geometry/orientation comparisons bracket capture/normalization and source opening.
Ordinary periodic Preview still shows the raw framebuffer. See
[the orientation decision](decisions/INSPECTOR-ORIENTATION.md) for scope and tradeoffs.

`pnpm check` passes 197 tests in 49 files, formatting, typed lint, dependency/native
checks, strict types, build and all existing probe/asset/collector contracts. New
cases cover optional orientation replies/legacy geometry, native lookup errors,
actual PNG transforms in both landscape directions, cancellation and dimension
mismatch. Clang validates Objective-C syntax and method ranges against the 80-line
policy; DEBUG=0 contains no native module. The actual RN 0.70 Simulator app builds
and installs with the pod. These checks do not claim release-binary size or every
RN/iOS architecture combination.

The SDK artifact passes ES2015 ESM/CJS, production-off callbacks and TypeScript 3.8.3
declarations. The final archive is installed offline in the three approved fixtures.
The optional Expo CNG plugin uses Expo 58's real Podfile mod; its contract check passes
setup preservation, idempotence, quoted paths/Ruby parsing, missing-target rejection
and no Android mutation. An Expo iOS native binary is not claimed. No new fixture
project, profiler, predefined log adapter or diagnostic export is introduced.

Earlier limitation-only evidence remains historical and is superseded for the pod-
enabled Simulator path by the final native run. Installed editor GUI launches and
physical devices remain outside this proof. Continue with BKB-039 broader layout,
modal, list, monorepo and disconnected/unavailable-state acceptance.

Delivery gate:

- Hard Gate PASS: 197 tests/full checks, native compiler/release checks and actual
  six-route iOS editor execution pass; both landscape images were inspected upright.
- Purpose Gate PASS: the optional pod supplies missing interface orientation and
  bounded background image processing keeps inspection coordinates consistent with
  the displayed frame. The Expo mod preserves existing native setup.
- Liveliness PASS: existing Sticker direction, fonts, shared spacing, hierarchy
  accent and focus/disabled states remain; no new assets, menus or smaller text.
- Craftsmanship PASS: orientation measurement, image normalization and configuration
  have focused owners, typed validated boundaries and explicit cancellation/cleanup.
  Native/SDK/Expo evidence and limitations remain separate and reproducible.

## BKB-039: Inspector layout and lifecycle acceptance

The approved native matrix passes: Expo 58/RN 0.88.1 Hermes/Fabric Android,
RN 0.70.15 Hermes/Paper iOS 18.5 Simulator, and RN 0.62.3 JSC/Paper Android. See
`compatibility/inspector-acceptance-verification.json` for exact result paths, source
snapshots and command arguments. The checks cover nested/memo/forwardRef hierarchy,
ancestor native view props/source, FlatList row 30 after a native scroll, shared JSX
outside the app root, project/global editor selection, full-screen modal roots,
suspended-root recovery and real runtime disconnection.

Each source action executes an actual Node recorder and verifies the canonical file
and one-based JSX line/column. Modern combined nested/wrapped checks execute four
commands per fixture. The RN 0.62 scenario separates nested and wrapped checks and
executes five commands. That renderer omits earlier owner entries across memo/
forwardRef; this remains an explicit hierarchy-fidelity limit. Both its plain nested
ancestor and wrapped leaf open their correct source. Full component props are not
implied: RN's inspector API can return the first native descendant's props/source.
The panel now labels them Native view props and explains the scope. The restored
Expo inspector screenshot was visually inspected with the existing Sticker layout.

The provider assigns weakly keyed opaque root IDs. Geometry comparison detects a
root replacement even with identical bounds. Tests cover stable/different roots,
missing roots, replacement during native measurement and asynchronous lookup errors
without leaking exceptions into the application callback. Native modal checks reject
source actions from the earlier root before and after modal dismissal. Applications
register the active modal View via the existing root callback; automatic discovery
of arbitrary portals or sheet/window variants is not claimed.

Babel metadata accepts up to 16 explicit additional sourceRoots. Shared paths remain
relative to the app; the desktop's canonical workspace/sibling authorization remains
independent. Real Babel checks cover declared shared paths, production and dependency
exclusion, unlisted directories and invalid configuration. Fixture Metro defaults are
preserved, with scoped watch folders and React resolution into the owning app.

`pnpm check` passes 200 tests in 50 files, formatting, typed lint, import/native
function checks, strict types, build and all existing probe/asset/collector contracts.
The focused root/session/navigation run passes 10 cases. Packed SDK output passes
ES2015 parsing, production-off callbacks and TypeScript 3.8.3 declarations. The three
fixtures use packed SDK installations; no native pod ABI or app rebuild is needed
for the root-ID addition. S38 retains orientation and gesture acceptance evidence.

Native probes restore app/entry/Babel/Metro/pairing hashes, debug-host preferences
and reverse mappings. Owned temporary scenario/shared modules and test processes are
removed. Final cleanup confirms no temporary shared/inspection directories or owned
Metro servers remain; the pre-existing Metro on 8088 stays running. The task-booted
Simulator returns to shutdown. Failed setup/expectation probes are not compatibility evidence. Physical
devices, every intermediate RN minor, additional monorepo layouts and Expo iOS binary
execution retain their existing gaps. No profiling or diagnostic export is added.

Delivery gate:

- Hard Gate PASS: 200 tests/full checks and native source execution pass within the
  declared renderer limits. Unavailable roots and disconnected runtimes cannot keep
  an active inspection UI or continue source opening.
- Purpose Gate PASS: opaque root identity closes same-size surface replacement;
  explicit shared-source metadata supports monorepo navigation without broadening
  file authorization. Native prop labeling reflects actual renderer output.
- Liveliness PASS: Sticker styling, fonts, 14px authored-text minimum, shared spacing
  and native control states remain. No new visual asset, menu or padding override.
- Craftsmanship PASS: focused SDK/root/path changes have bounded interfaces and
  asynchronous error handling. A reusable scenario exercises the approved fixtures;
  exact source arguments, fixture restoration and renderer limitations are recorded.

## BKB-040: fetch/XHR lifecycle capture

The optional `@bkb/core/network` entry provides typed lifecycle callbacks, per-request
correlation, overlapping/reused XHR tracking, abort/error/timeout classification,
synchronous fetch-to-XHR duplicate suppression and bounded ownership/cleanup.
The application callback can forward events through its paired SDK logger; this
does not add a dedicated Network transport or UI. See [Network capture](NETWORK.md)
and `compatibility/network-capture-verification.json` for exact boundaries.

`pnpm check` passes 210 tests in 52 files, formatting, typed lint, dependency/native
rules, strict types, build and existing contracts. Ten focused network tests include
a real loopback HTTP server, native Request metadata, untouched response bodies,
reentrant XHR reuse and sink disposal, original errors, cancellation, competing hook
owners and tracking limits. Packed CJS/ESM parses as ES2015; production-off access
is isolated and the optional entry compiles with TypeScript 3.8.3.

Native Android probes pass RN 0.62.3/JSC, RN 0.70.15/Hermes and Expo 58.0.26 with
RN 0.88.1/Hermes development build. Each controlled server observes exactly four
requests: fetch, direct XHR, reset/reused XHR and a cancelled pending XHR. Each run
produces four IDs/eight lifecycle events, intact application bodies and restored
hooks. RN native XHR must be reset before reopening; the probe follows that host
contract. Timer-based cancellation preserves the application abort callback.
Fixture input hashes, debug-host preferences and reverse mappings are restored.
Failed setup/scenario runs do not count as compatibility evidence.

Fetch finishes at headers and returns a chained promise. Headers/body inspection,
configurable redaction and detailed timing remain BKB-041. Native API coverage and
Network UI remain BKB-042/043. Native iOS, physical devices, intermediate RN minors,
deferred polyfills, cached networking references and separately imported Expo APIs
retain explicit gaps. No new fixture, profiling or export feature is introduced.

Delivery gate:

- Hard Gate PASS: full checks and three native result files verify the declared
  lifecycle contract; native constraints and unfinished UI/transport are explicit.
- Purpose Gate PASS: optional global hooks supply correlation without consuming
  streams; bounded tracking and owned restoration protect application requests.
- Liveliness PASS: no interface changes; existing Sticker theme, shared spacing,
  fonts and control states remain untouched.
- Craftsmanship PASS: typed callback entry, ten focused tests, legacy SDK artifact
  checks and one reusable native scenario cover the implementation's main risks.

## BKB-041 through BKB-043: Network workbench

The [Network inspector](NETWORK.md) now includes bounded/redacted headers and
materialized text/JSON previews, elapsed request timing, optional Android native
HTTP metadata, per-API coverage and an Electron list/detail view. Response streams
and binary bodies are omitted rather than cloned, consumed or locked. URL query,
fragment and credentials are removed; field/pattern redaction and UTF-8 input
limits precede transport. Headers/preview values are summaries rather than raw
wire data. DNS/TLS breakdown and streamed-body completion are not claimed.

`pnpm check` passes 216 tests in 54 files, formatting, typed lint, import/native
rules, strict types, build and existing contracts. Sixteen focused Network tests
cover original response/error identity, real fetch bodies/cancellation, XHR headers
and JSON redaction, timing, overlapping/reused XHR, recursion, disposal, hook
ownership, native bridge validation, bounded history and workspace/runtime isolation.
Scoped Clear retains coverage and does not remove Console or Native Logs.
The packed optional entry parses as ES2015 and compiles with TypeScript 3.8.3;
production-off tests include both JS and native bridge callbacks.

The three approved Android fixtures pass enriched global fetch/XHR capture:
RN 0.62.3/JSC, RN 0.70.15/Hermes and Expo 58.0.26/RN 0.88.1 development build.
Each controlled server sees four requests and eight correlated lifecycle events,
without fetch-to-XHR duplication; original application bodies and abort callbacks
remain intact. The optional Java interceptor/bridge is compiled into the RN 0.70
**debug** source set and independently passes the same native contract with no JS
fetch/XHR hooks. Its app-owned OkHttp application interceptor preserves existing
client configuration, response/error objects and body ownership. The helper rate
limit can yield partial history; native iOS, other native combinations and separately
imported Expo APIs stay explicitly unverified.

`pnpm test:network-desktop` passes against actual paired SDK producers and loopback
HTTP servers. It exercises JSON POST, HTTP 503, a failed connection, redirects,
stream preservation, two workspaces, simultaneous runtimes in one workspace,
Metro/device selection filters, disconnection, Pause/Resume and isolated Clear.
Sheet/Vinyl contrast and control geometry pass; responsive details work at 200%
zoom with a 14px authored-text minimum and no document overflow. The flow follows
the existing selector contract: changing Metro/device clears the selected runtime.
Native device identification still uses the existing binding mechanism; desktop
filter tests with unbound producers do not establish physical-device coverage.

Result paths, installed SDK hashes, native configuration restoration and limits are
recorded in `compatibility/network-inspector-verification.json`. The final SDK
archive is installed offline in the three fixtures with their pinned Node versions.
Temporary HTTP/Metro/agent processes, reverse mappings and fixture entry modules
are cleaned up. Existing Metro on 8088 is preserved. There is no profiling,
user-facing export or persistent diagnostic history.

Delivery gate:

- Hard Gate PASS: full checks, controlled HTTP traffic, three JS/native fixture
  contracts and the optional Android native path verify the declared scope.
  Body omission and unverified API/platform states remain visible.
- Purpose Gate PASS: the request table is the primary task; shared details hold
  headers, bodies, outcome and timing. Coverage is a disclosure so it does not
  displace traffic. Existing table layouts allocate space according to content.
- Liveliness PASS: Sticker ENERGY 2 / RHYTHM 2 / MOTION 1, fonts, Sheet/Vinyl tokens,
  lime selection and shared spacing/control recipes are preserved. Both themes,
  keyboard-operated selectors/rows/back controls and zoom reflow are exercised.
- Craftsmanship PASS: optional typed collector/native APIs reuse authenticated
  SDK transport and bounded history. Shared table, filters and inspection panes
  avoid feature padding overrides. Native helpers have explicit ownership, debug
  source-set exclusion, idempotent cleanup and the 80-line function check.

## BKB-079 and BKB-080: committed re-render observation

The optional `@bkb/core/renders` entry supplies the observer foundation described in
[Re-render observer foundation](RENDERS.md). React 16 effect-tag and React 18/19
flag adapters read actual committed work, preserve DevTools callback results and
exclude reused memo bailout fibers. Existing mounts are seeded without claiming
new mount work. Instance IDs, update/mount counts, baseline reset, unmount events,
weak identity tokens and immutable bounded previews are implemented. No profiler
callback/recording, CPU/heap sampling or render/commit duration is enabled.

The paired logger now composes Inspector and Renders diagnostic channels. Exact
workspace/target/runtime/provider start/reset/stop commands use its authenticated
socket, with request identity, bounded replay protection, timeout and replacement
checks. Render events use ordinary sequenced SDK transport and the existing
canonical render-event schema, so workspace/runtime identity and temporary history
retention apply. The optional sessions/capability projection explicitly describes
backend-only support; no overlay or Re-renders product view is advertised.

`pnpm check` passes 226 tests in 57 files, formatting, typed lint, import/native
checks, strict types, build and existing contracts. Ten focused observer/value/socket
tests cover three generation adapters, memo bailout identity, class state and mount
counts, unsupported context, immutable/redacted/limited values, owned callback
restoration, actual SDK command/event routing and stale-runtime rejection. Packed
CJS/ESM parses as ES2015 and the optional entry compiles with TypeScript 3.8.3;
production-off and disabled target isolation remain verified.

Native Android acceptance passes the existing RN 0.62.3/JSC/React 16.11,
RN 0.70.15/Hermes/React 18.1 and Expo 58.0.26/RN 0.88.1/Hermes/React 19.3 fixtures.
Controlled prop, hook and class-state updates expose expected before/after values;
reference-only props, supported contexts, opaque-hook Unknown and possible-parent
attribution are verified. Memo and PureComponent bailouts produce no committed
update events. Real mounts/unmounts, cumulative counts, reset and stop are checked.
Strict Mode invocation deltas are recorded separately: the Expo hook step invokes
the function twice while producing one observed committed update. The RN 0.62
start/reset/stop and event path uses the SDK socket without CDP.

The source-metadata Babel plugin now hoists metadata per JSX site. Development,
production and dependency transform checks pass, and native memo/PureComponent
cases confirm BKB metadata no longer introduces new prop references each render.
Source file/line/column labels are copied when available; source opening remains
BKB-082. React 16 committed context values are unavailable and stay Unknown rather
than using a restored context default as a fake before/after value. Opaque hooks,
accessors, redacted/truncated values and field limits restrict cause attribution.

`compatibility/render-observer-verification.json` records exact result paths and
matching SDK hashes. Native probes restore entry/pairing/configuration hashes,
remove their scenario modules and reverse mappings, force-stop only their fixture
apps and stop owned HTTP/Metro/agent resources. The pre-existing Metro on 8088 is
preserved. React 17 had no installed adapter at this verification point; the
supplement below adds it. Other intermediate minors,
native iOS, physical devices, comprehensive external-store/list/concurrent cases,
overlay geometry and full target/reload UI acceptance remain explicit gaps or
BKB-081 through BKB-083. No export or persistent diagnostic history is added.

Delivery gate:

- Hard Gate PASS: 226 tests/full checks, ten focused tests, packed SDK and three
  native results verify the declared backend scope. Unsupported context/renderer
  layouts stay unavailable or Unknown; no profiling or unimplemented overlay is claimed.
- Purpose Gate PASS: performed-work evidence and alternate identity prevent commit
  totals/bailouts from becoming false re-render counts. Immutable limited previews
  and conservative causes expose what the backend can actually observe.
- Liveliness PASS: no new interface, visual asset, font or spacing recipe. Existing
  Sticker screens and native application layouts remain intact; metadata hoisting
  removes instrumentation-induced prop-reference changes.
- Craftsmanship PASS: small versioned adapters, typed pure SDK contracts and shared
  schema/transport preserve legacy toolchains. Getter avoidance, weak identities,
  bounded retention, exact-runtime commands and idempotent hook cleanup have focused
  and native evidence. Overlay/UI acceptance remains explicitly open.

## React 16–18 observer range: React 17 supplement

The observer now includes `react17-flags-v1`, closing the missing generation between
React 16 and 18. React 16.11 is the lower bound matching RN 0.62 and the SDK peer
requirement. React 17 uses performed-work flags but does not expose committed
context values; its context-only attribution remains Unknown. The source references
and exact scope are recorded in [Re-render observer foundation](RENDERS.md).

A small optional Node check runs actual matching React/test-renderer packages for
16.11.0, 17.0.2 and 18.3.1. All three pass props, state/hooks, context/unknown,
reference-only changes, memo/PureComponent bailout, parent evidence, mounts,
unmounts, baseline reset and stop. No new mobile fixture or product dependency is
added. Fourteen focused observer/value/socket tests and focused typed lint pass;
the earlier full 226-test run remains the baseline rather than a claimed new full
run. The current artifact's CJS hash and representative reconciler results are in
`compatibility/render-observer-verification.json`; original native results retain
their original hashes. No new native React 17 or every-minor/device claim is made.

Delivery gate:

- Hard Gate PASS: three actual representative reconcilers and fourteen focused
  tests pass. The React 17 context limitation and native verification boundary are explicit.
- Purpose Gate PASS: the missing flags adapter closes React 16–18 generation coverage;
  an optional three-version check keeps routine validation small.
- Liveliness PASS: the existing interface, Sticker theme and shared layout are unchanged.
- Craftsmanship PASS: one isolated adapter branch, bounded existing observer semantics,
  exact test-only package versions and reusable scenarios avoid new mobile fixtures.
