# BKB implementation TODO

Status: S0/S1 and scoped S3-S10 delivery have recorded evidence. S2 reconciliation
closes BKB-014/016 using existing S5 records. BKB-017 now has physical Android
binding/log evidence on OPPO CPH2239 / Android 11 with the RN 0.70 fixture. S11/BKB-053 is not started and must wait
for an explicit owner instruction. See [reconciliation](docs/S2-RECONCILIATION.md)
and [validation evidence](docs/VALIDATION.md).
Execution order, dependencies, and exit gates: [implementation plan](docs/IMPLEMENTATION.md).
Product scope: [technical plan](docs/PLAN.md). Expo scope: [Expo plan](docs/EXPO.md).

Check items only after implementation and relevant verification. Existing documentation
is tracked separately from runtime delivery. Task IDs remain stable as tasks evolve.

Active scope revision: profiling is excluded for now. Assets, Images, read-only
Storage and Re-renders replace that work. See [the detailed plan](docs/DEVELOPMENT-TOOLS.md).
Task IDs BKB-018 and BKB-044 through BKB-052 are deferred, not completed or reassigned.
Existing profiler evidence is historical and is not an active release requirement.

## Existing planning baseline

- [x] Define product scope, multi-project/Metro routing, device binding, and selectors.
- [x] Define generic custom SDK interfaces; defer predefined library logging adapters.
- [x] Define English-only engineering, TypeScript, and native rules with an 80-line function limit.
- [x] Define the original Vercel theme/font baseline. The owner has replaced it with the Hallmark Sticker implementation below.
- [x] Define Expo native/development workflows and explicitly exclude Expo Go.
- [x] Document implementation stages, dependencies, acceptance gates, and this task list.

## S0: Scope and compatibility inventory

- [x] BKB-001: Enumerate every RN minor from 0.62 to the pinned stable 0.8x upper bound; map relevant Expo SDKs and pin fixture patches with source evidence.
- [x] BKB-002: Inventory macOS/Android/iOS hardware, historical toolchains, and required permissions; record missing environments explicitly.
- [x] BKB-003: Define isolated fixture installation/build instructions, independent lockfiles, and packed-SDK testing for old and modern environments.
- [x] BKB-004: Record monorepo, four-package boundaries, agent-process transport, protocol/SDK release strategy, and initial fixture choices in a decision record.

## S1: Minimal executable scaffold

- [x] BKB-005: Create the pnpm workspace and initial desktop/agent/protocol/SDK packages with compatible pinned tools and a lockfile.
- [x] BKB-006: Configure formatting, strict per-environment TS checking, typed lint, unused-symbol checks, and the exact 80-line function policy.
- [x] BKB-007: Enforce package/import boundaries and dependency-cycle checks; keep desktop runtime dependencies out of SDK artifacts.
- [x] BKB-008: Implement a runnable Electron main/preload/renderer and separate agent with a validated real handshake and owned shutdown.
- [x] BKB-009: Connect local font assets and System/Light/Dark foundations without creating nonfunctional tool panels.
- [x] BKB-010: Add meaningful protocol/IPC tests, real root check/build commands, CI, and clean-checkout setup instructions.

## S2: Integration feasibility

- [x] BKB-011: Build/run RN 0.62 JSC, transitional Hermes, and current RN fixtures; prove SDK artifact compatibility and actual log delivery.
- [x] BKB-012: Prove current Expo development-build attach while preserving its configuration. Historical Expo fixture work is deferred by the owner-approved three-fixture scope.
- [x] BKB-013: Probe runtime discovery/protocol differences, inspector client conflicts, and reconnect identity across fixture generations.
- [x] BKB-014: Paper/Fabric and legacy RN renderer inspection, reported hierarchy/native props and source metadata are proven by BKB-037 through BKB-039 within their recorded fixture scope. The chosen SDK/native renderer integration supersedes the old full React DevTools frontend exploration; no full composite-props or universal renderer claim. See docs/S2-RECONCILIATION.md.
- [x] BKB-015: Prove Android preview/hit-testing and real middle-click navigation to an external editor (captured-frame portrait probe on Paper RN 0.70 and Expo/Fabric RN 0.88; continuous preview remains S5 work).
- [x] BKB-016: RN 0.70/iOS 18.5 Simulator capture/tooling prerequisites, scaling/zoom, both landscape directions and configured middle-click/keyboard/source actions have BKB-036/038/039 evidence. Capture uses simctl rather than a ScreenCaptureKit consent flow; automatic inspect orientation requires the optional debug pod. Wider OS/security-policy combinations remain unverified. See docs/S2-RECONCILIATION.md.
- [x] BKB-017: Native binding/log feasibility is complete within recorded scope: the three Android emulator fixtures, RN 0.70/iOS 18.5 Simulator and physical OPPO CPH2239/Android 11 using RN 0.70.15/Hermes. Phone proof verifies nonce/PID/UID ownership, Logcat marker, reload/restart and host USB transport-loss invalidation, rebind, immutable origins, Stop/Unbind and restored setup/installation. Physical Preview/inspector/LAN and other combinations remain unverified; physical iOS is unsupported. See docs/PHYSICAL-ANDROID-NATIVE.md.
- [x] BKB-019: Record the three-fixture evidence and integration decisions; preserve unresolved constraints and move to independent S3 work under the owner-approved fixture scope.

S2's original observations remain in [feasibility findings](docs/S2-FEASIBILITY.md)
and [feature observations](compatibility/verification.json). The current disposition
is in [S2 reconciliation](docs/S2-RECONCILIATION.md). The Expo 58 fixture runs RN 0.88.1;
Paper/Fabric/legacy inspector and selected Simulator feasibility are now covered by
later S5 records. The original full React DevTools frontend exploration is superseded
by the active SDK/native inspector path. Historical Expo and untested platform/minor
combinations remain unverified. BKB-017 now closes the remaining physical Android
binding/log gate for the recorded phone; no S2 ticket remains unchecked.

Development fixture scope is fixed to RN 0.70, latest pinned Expo/current RN, and
RN 0.62. No additional fixture projects are scheduled. The lower-bound rerun passed
SDK logs/tables/spans, reload identity, native logs and screenshot capture.
Earlier React callback/native-memory observations remain historical only. RN 0.62
CDP remote inspection remains unverified; its SDK/native inspection path has separate
BKB-037/039 evidence.

## S3: Connection foundation

- [x] BKB-020: Implement versioned handshake/event/capability schemas and typed project/workspace/Metro/device/app/runtime identities.
      Delivered registry version 1 with typed identity edges, negotiated SDK metadata,
      complete capability reports and registry-backed Connections coverage. Native
      ownership still requires a current verified session; no new iOS support is claimed.
      See docs/IDENTITY-REGISTRY.md and compatibility/identity-registry-verification.json.

- [x] BKB-021: Implement persistent project roots, explicit multi-Metro registration, and Community CLI/Expo runtime discovery (loopback origins and explicit reconnect; native binding is implemented by BKB-022 within recorded platform limits).
- [x] BKB-022: Implement Android and Apple device discovery, verified application/process binding, and manual resolution of ambiguous targets.
      Verified explicit Simulator UDID/bundle/PID, installed executable, current-user UID
      and microsecond process birth with SDK nonce proof. Stop/start, JS reload, native
      restart, rebind and Simulator shutdown pass in the existing RN 0.70 fixture.
      Ambiguous process lookup fails; same-name devices expose IDs. See
      docs/SIMULATOR-BINDING.md and compatibility/simulator-binding-verification.json.

- [x] BKB-023: Implement loopback/LAN pairing, token validation, target authorization, reconnect generations, and Expo Go exclusion handling.
      Temporary private-interface LAN sessions use separate workspace/app-scoped tokens,
      expire after 15 minutes and revoke on Stop/Replace/interface loss. Local ports survive
      restart; listeners share runtime ownership and reject stale sockets. See docs/PAIRING.md.
      Host LAN/SDK/Electron flows are verified; physical-device LAN coverage remains unverified.
- [x] BKB-024: Implement bounded event routing, temporary in-memory history, Clear, retention/quotas, redaction and artifact ownership; exclude history export and cross-restart persistence.
      Workspace/global quotas, 30-minute receipt-time expiry, visible loss counters,
      replay-aware scoped Clear and pre-buffer redaction are implemented. Existing asset
      ownership/cleanup contracts remain enforced. See docs/EVENT-RETENTION.md.
- [x] BKB-025: Implement Project/Metro/Device/App selects, saved context, disconnected/unbound states, and target-scoped preferences.
      Validated bounded presentation settings restore workspace selectors and scoped
      Console/Native Logs filters. Missing choices stay unavailable; connections, bindings
      and diagnostics are not restored. See docs/SAVED-CONTEXT.md.
- [x] BKB-026: Verify two projects/two devices, worktrees, PID reuse, late responses, and reconnect cannot cross-route data or commands.
      Automated matrix uses real SDK sockets and a controlled two-device adapter;
      concurrent/late native proofs and cross-workspace Refresh cooldown isolation
      have regression coverage. See docs/ROUTING-VERIFICATION.md for evidence and limits.

S3 progress: saved offline Metro registrations, Reconnect/Forget controls, a Metro
selector, endpoint ownership checks, independent connections and stale-response
rejection are implemented. SDK runtime slots now have one current socket owner;
replaced sockets and obsolete workspace registrations cannot publish events.
SDK capability states and Android device/process challenge binding are implemented.
Registry identities and canonical capability projection are delivered by BKB-020.
The selected iOS Simulator binding path is verified. SDK reconnect policy and bounded
event retention are delivered by BKB-023/BKB-024. Saved selection and scoped filters are delivered by BKB-025. BKB-026 closes the automated multi-project/device routing matrix. Other RN/iOS
combinations and simultaneous physical-device networking remain outside current evidence.

## S4: Console, Native Logs and generic custom SDK

- [x] BKB-027: Finalize createLogger configuration and log/table/channel/span contracts, including failure, lifecycle, and wire serialization behavior.
- [x] BKB-028: Implement generic SDK transport, safe bounded serialization, idempotent initialization, batching, reconnect, and event/drop tracking.
- [x] BKB-029: Implement production-disabled SDK behavior and verify actual packed artifacts in legacy RN and Expo native fixtures.
- [x] BKB-030: Capture runtime JS console events and compatible SDK fallbacks without duplicate wrappers or recursive logging.
      BKB-027 through BKB-030 have API/transport/production-off artifact coverage and
      final packed-SDK Android evidence in the three approved fixtures. Console fallback
      is explicit, singleton and reversible; fresh CDP evidence is Expo-only. See
      docs/SDK-LOGGING.md and compatibility/sdk-contract-verification.json.
- [x] BKB-031: Ingest Metro/Expo CLI output into Console with a Metro source label through owned processes or explicit reporter/file integrations; retain server ownership and avoid duplicate forwarded JS events. No separate Metro Output tool.
- [x] BKB-032: Implement Native Logs with Android Logcat and iOS Unified Logging labels, verified application/process scope, restart handling and explicit coverage; keep it separate from Console.
      Android retains three-fixture evidence. RN 0.70 Hermes/Paper now verifies iOS 18.5
      Simulator Unified Logging, process proof, JS/native replacement and shutdown.
      Coverage is limited to Unified Logging; physical iOS remains unsupported.

- [x] BKB-033: Evolve and rename Logs to Console for JS runtime, Metro output and custom SDK logs; add source/channel/level filters, expandable payloads, dedicated table/span details, pause/resume, scoped Clear, permitted copy and search in the shared list/detail layout. Do not mix native logs or create an overlapping JS/Metro destination.
- [x] BKB-034: Implement source-map resolution and safe editor launching with global/project preferences and missing-source handling.
- [x] BKB-035: Verify real multi-project log origins, SDK contracts, circular/oversized payloads, desktop failure, reload, and full queues.

Source-navigation shortcuts are implemented globally: configurable mouse/key gesture
(default middle-click), keyboard alternative, editor presets/custom CLI arguments,
private persistence, recording/test controls and restore defaults. See
[settings behavior](docs/SOURCE-NAVIGATION.md). BKB-034 adds per-project editor overrides and Console live-Metro/local stack navigation.
Preview-to-editor wiring and BKB-038 orientation acceptance are delivered within recorded native coverage. See compatibility/source-console-verification.json
for two-project desktop and Expo Android mapping evidence and explicit coverage limits.
A shared validated editor launcher and fixture-only Android inspector route now have execution evidence.

## S5: Preview and element inspector

- [x] BKB-036: Implement Android and iOS Simulator previews from the proven approaches, including permission, frame, and process cleanup.
- [x] BKB-037: Implement inspect mode, Paper/Fabric hit-testing, component hierarchy, props details, and source-metadata fallback.
- [x] BKB-038: Configurable middle-click, keyboard/action editor routes, project/global editors and zoom-correct image coordinates are implemented. Android landscape and both iOS Simulator landscape directions pass native source-navigation acceptance. The optional debug-only iOS pod supplies authoritative orientation for normalized inspection PNGs; Expo CNG has an optional Podfile plugin. See compatibility/inspector-editor-verification.json for exact coverage and limits.
- [x] BKB-039: Verify nested/wrapped components, FlatList after scroll, explicit active-root modals, shared monorepo sources, editor overrides, and disconnected/unavailable-root recovery in the three approved fixtures. Opaque root identity rejects replaced roots with identical bounds. Renderer host-props scope and RN 0.62 wrapper ancestry limits are explicit. See docs/INSPECTOR-ACCEPTANCE.md and compatibility/inspector-acceptance-verification.json.

## S6: Network inspector

- [x] BKB-040: Optional fetch/XHR SDK collector with typed start/end events, stable request correlation, cancellation, synchronous fetch-to-XHR duplicate prevention, bounded tracking and owned-hook cleanup. Native Android execution passes RN 0.62/JSC, RN 0.70/Hermes and Expo 58/RN 0.88 development build. See docs/NETWORK.md and compatibility/network-capture-verification.json for boundaries; BKB-041 through BKB-043 supply the subsequent transport/UI delivery.
- [x] BKB-041: Bounded/redacted header and materialized text/JSON previews, monotonic elapsed duration, final URL/redirect metadata and omission reasons are implemented. Streams and binary bodies remain unread; no DNS/TLS breakdown is claimed. See docs/NETWORK.md.
- [x] BKB-042: Optional debug-only Android OkHttp metadata interceptor and SDK bridge pass RN 0.70 native execution. Runtime-reported per-API coverage is projected in Connections/Network; global fetch/XHR passes the three approved fixtures. Native iOS, other native combinations and separately imported Expo APIs remain explicitly unverified. See compatibility/network-inspector-verification.json.
- [x] BKB-043: Network request table/detail, URL/method and failure filters, duration sorting, pause/resume and isolated clear pass Electron acceptance against a real HTTP server through HTTP 503, connection failure, redirect, stream preservation, project/Metro/device filters, simultaneous runtimes, disconnection, themes and 200% zoom. History remains bounded and temporary; no export.

## Scope transition and shared diagnostics contracts

- [x] BKB-061: Remove React Profiler callbacks and CPU/heap/native-memory/energy capture from default native probe acceptance; preserve historical evidence and generic SDK log/table/span contracts. Version-2 recording and probe boundary tests are implemented; revised fixtures passed Babel transforms, without claiming a new native run.
- [x] BKB-062: Define versioned Assets/Images/Storage/Re-renders capabilities, bounded events and commands, artifact/request/runtime ownership, redaction and cancellation semantics alongside S3. Internal schemas, pure correlation checks and a TS 3.8 provider consumer are verified. These contracts were a baseline; scoped dispatch, registration and collectors are delivered by the subsequent S3-S10 tickets, with platform gaps recorded separately.

## S7: Assets and bundle size

- [x] BKB-063: Import validated Community CLI/Expo bundle, source-map and asset/analysis artifacts with workspace/build provenance; keep device selection optional.
- [x] BKB-064: Analyze actual artifact totals and module/package attribution with explicit approximation/unattributed bytes; distinguish source, bytecode, source maps and compression bases.
- [x] BKB-065: Inventory referenced asset/platform/scale variants, known file bytes and duplicate content hashes without claiming unreferenced files are unused.
- [x] BKB-066: Add searchable size rankings/details, source navigation and compatible snapshot comparisons with added/removed entries and deltas.
- [x] BKB-067: Add explicit owned bundle generation with progress/cancellation while preserving existing Metro/Expo configuration; never execute scripts on folder discovery.
- [x] BKB-068: Verify expected bytes/contributors/deltas, artifact mismatch rejection, monorepo paths, cleanup and context isolation inside the three approved fixture projects.

S7 evidence and usage: [ASSETS.md](docs/ASSETS.md), [artifact verification](compatibility/assets-verification.json). Android production JS artifacts were verified in the three approved fixtures; Atlas/RAM import and bytecode-specific attribution remain unsupported.

## S8: Images and image loads

- [x] BKB-069: Implement optional RN Image/ImageBackground development instrumentation while preserving callbacks, refs, sources and original application exceptions.
- [x] BKB-070: Implement a separate version-compatible Expo Image integration and advertise actual event/cache/byte/progress coverage.
- [x] BKB-071: Correlate image instance/source revision/load lifecycle; settle completion once and distinguish failure, source change, unmount and confirmed cancellation.
- [x] BKB-072: Add image load lists/details, duration/dimensions, repeated-load ranking, conditional metadata, source navigation and safe available thumbnails without extra image fetches.
- [x] BKB-073: Verify local/remote/cached/error/repeated/source-switched/list/unmount cases, callback behavior, no duplicate loads and reload/context ownership in existing fixtures.

## Desktop experience alignment

Owner-approved requirements: [DESKTOP-DX.md](docs/DESKTOP-DX.md) and
[decision 0003](docs/decisions/0003-desktop-dx-alignment.md). Keep Sticker styling.
Completed S7/S8 items above describe their tested baseline; they do not complete
these new workflows. BKB-033 and BKB-088 through BKB-098 record the subsequent
Console, shared layout, collector/filter/structured-detail and Refresh delivery.

- [x] BKB-088: Record the revised product plan, tool naming and acceptance gates; retain the current theme and remove the header subtitle so branding reads BKB alone.
- [x] BKB-089: Implement a reusable resizable list/detail composition with real Console/Assets/Images consumers, narrow-layout Back navigation, focus/scroll restoration and shared spacing recipes.
- [x] BKB-090: Add guided optional integration/setup and meaningful workspace/Metro/device/app ownership states; present app contexts coherently without merging transports by names or disguising unbound identity.
- [x] BKB-091: Implement versioned, bounded Asset Explorer inventory from the development Metro graph and optional runtime asset registration, with explicit coverage, workspace/runtime generations and cancellation.
- [x] BKB-092: Implement authorized bounded asset previews and known variant/size/dimension/font metadata; guard paths, origins and active formats; never fetch arbitrary authenticated image URLs for a preview.
- [x] BKB-093: Add visual Asset Explorer as the Assets destination with search/kind/size filters and duplicate/source details; preserve S7 as Bundle Analysis and keep measurement/observation bases separate.
      Owner clarification implemented: Assets automatically discovers/measures the selected
      Metro bundle and exposes Refresh, with entry/platform in collapsed Bundle settings.
      Bundle Analysis is a separate menu and stays available for review after the full
      feature set is delivered. SDK registry APIs remain backend metadata, not an extra
      inventory picker in the bundle list.

- [x] BKB-094: Prove and implement safe automatic RN Image/ImageBackground registration by version/capability/import order; preserve callbacks/refs, app behavior and existing tooling, with explicit limited wrapper fallback where needed.
- [x] BKB-095: Prove and implement the separate automatic Expo Image path in the approved app-specific development build; retain normal Metro/Babel/native setup and exclude Expo Go.
- [x] BKB-096: Align Images with visual list/detail inspection, useful safe previews, outcomes, duration/repeated-load ranking and evidenced natural/display/DPR diagnostics; keep unavailable metadata honest.
- [x] BKB-097: Verify revised setup, Console/Native Logs separation, Metro source filtering, Assets/Images, callbacks/refs, no duplicate loads, context/reload isolation, retention and config restoration in the three existing fixtures; check both themes, keyboard/focus, 14px text and 200% zoom. S9's owner-approved priority exception does not complete this gate.
      Closed for the three approved Android fixtures using existing Assets/Images
      evidence plus verified native process binding, Metro bundle errors, scoped Console,
      runtime expiry and exact configuration restoration. Electron checks cover table/span,
      filters, Clear, keyboard, themes, 14px text and zoom. See docs/CONSOLE-NATIVE.md and
      compatibility/native-logs-verification.json. This does not claim untested Simulator,
      physical iOS, every RN intermediate release, or completion of S3/S4 as a whole.
- [x] BKB-098: Add visible development Refresh with remappable Cmd+R/Ctrl+R preferences, conflict handling, explicit selected-Metro/per-runtime reload scope, pending/error/capability states and stale/duplicate rejection; prevent Electron-shell reload and do not restart external Metro processes or clear caches. Verify broadcast scope and runtime replacement.
      Delivered with explicit SDK callback runtime scope, selected-Metro broadcast,
      saved shortcut recording/conflicts, retired runtime capability, stale registration
      rejection and Electron shell reload prevention. Three Android fixture runtime
      replacements and exact input restoration pass; see docs/REFRESH.md and
      compatibility/refresh-verification.json. Broadcast sent does not mean every client reloaded.

## S9: Read-only Storage

Owner explicitly prioritized S9 on 2026-11-19. Storage's evidence remains distinct
from the subsequently delivered desktop alignment and binding work. Evidence:
[STORAGE.md](docs/STORAGE.md).

- [x] BKB-074: Implement explicit development provider registration with provider/namespace identities and a bounded read-only listKeys/readValues contract.
- [x] BKB-075: Implement an AsyncStorage inspector provider and project-defined provider extension; keep predefined custom-log adapters deferred and disclose enumeration/snapshot limits.
- [x] BKB-076: Implement authenticated, generation-scoped key/value reads, batching, late-result rejection, redaction and provider disposal; expose no write/delete/clear commands.
- [x] BKB-077: Use the shared provider/namespace/key list and selected-value detail layout; add search, on-demand bounded values, raw/JSON details, refresh/missing/error/truncation states and permitted copy.
- [x] BKB-078: Verify expected values, Unicode, large stores, concurrent app changes, failed reads, redaction, no writes and target isolation in the three fixtures.

## S10: Re-renders

- [x] BKB-079: Optional versioned React 16/17/18/19 commit observers include representative real reconciler checks for React 16.11, 17.0.2 and 18.3.1. The three approved Android fixtures retain their recorded React 16/18/19 native proof, excluding memo/PureComponent bailouts and preserving DevTools callbacks. Exact-runtime SDK controls/events include RN 0.62/JSC. No profiling or durations. See compatibility/render-observer-verification.json.
- [x] BKB-080: Bounded immutable prop/class-state/hook snapshots, supported React 18/19 context diffs, reference-only preview labels, source metadata and observed/possible/unknown causes are implemented. Legacy context/opaque or omitted values remain Unknown. Hoisted inspector metadata preserves memoization. Device highlights, the desktop workbench and scoped native acceptance are delivered by BKB-081 through BKB-083. See docs/RENDERS.md.
- [x] BKB-081: Opt-in non-interactive on-device outline/flash host, Paper/Fabric host bounds, bounded/coalesced updates, highlight controls, reduced motion, lifecycle invalidation and instrumentation subtree exclusion. Three-fixture Android screenshot/touch/expiry evidence is recorded; application scroll/layout invalidation and geometry limits are explicit in docs/RENDERS.md.
- [x] BKB-082: Desktop Re-renders workbench with descending instance counts, separate mounts, filtering/pagination, retained before/after commits, conservative causes, configured-editor navigation, baseline reset/Clear and bounded temporary history. Runtime/view cleanup, serialized target handover, stale-baseline protection, device-binding highlight gates and disconnected read-only history are implemented; Electron and paired-socket evidence is in docs/RENDERS.md.
- [x] BKB-083: Native/Electron acceptance passes in RN 0.62/JSC, RN 0.70/Hermes and Expo 58/Fabric: controlled counts/reasons/values, memo/Pure/Strict Mode/batching, external stores, keyed lists, actual clipped boxes/taps/scroll/layout, native reduced motion, supported rotation, source editor, unmount, project/device-filter switching, runtime reload and disposal. Configuration/device settings are restored; exact evidence and platform/geometry limits are in docs/RENDERS-ACCEPTANCE.md. S10 is closed within this three-fixture scope.

## S11: Active-feature hardening and release

Owner hold: do not start S11, including BKB-053, until a new explicit instruction.
All eight tickets below remain unchecked; this S2 reconciliation is not S11 execution.

- [ ] BKB-053: Verify the active feature gates using only the three approved fixture projects; keep other RN/platform combinations unverified and do not add fixture versions automatically.
- [ ] BKB-054: Validate active tools on the approved Expo development build, native rebuild/prebuild preservation and packed SDK installation; record other workflow gaps without adding fixtures.
- [ ] BKB-055: Verify all interactive flows, both themes, offline fonts, 14px minimums, keyboard/focus, reduced motion, and narrow/enlarged-text layouts.
- [ ] BKB-056: Run the 1,000-event/second load target and repeated long-session/reconnect tests; record hardware, resource growth, drop counts, and cleanup results.
- [ ] BKB-057: Verify privileged IPC/process boundaries, payload validation/redaction, editor arguments, disabled SDK artifacts, and temporary history isolation/clearing; no diagnostic export endpoint.
- [ ] BKB-058: Produce installable macOS desktop and SDK artifacts; verify native helper bundling, tool discovery, and available signing/notarization paths.
- [ ] BKB-059: Publish the evidence-backed compatibility manifest and write setup, troubleshooting, SDK API, editor, device, and Expo-native onboarding documentation.
- [ ] BKB-060: Run final scope/maintainability review and document release readiness, conditional features, and unresolved support gaps without publishing beyond authorization.

## Sticker theme and reusable UI migration

Design specification: [DESIGN.md](DESIGN.md). This intentionally replaces the old
Vercel direction. The existing Logs, Connections and Preferences views now use Sticker.

- [x] BKB-084: Pin/bundle Sofia Sans and Bowlby One SC with licenses, retain Geist Mono for technical content, and define the shared Sheet/Vinyl token/base layer.
- [x] BKB-085: Extract reusable Button/IconButton, Field/TextField/SelectField and actually needed layout/status primitives; migrate existing consumers while preserving handlers, refs and accessibility. Apply DRY/KISS without an unused UI framework.
- [x] BKB-086: Apply shared shell/panel/field/action/row spacing recipes, derived border compensation, responsive context layout and measured virtual-row geometry; remove per-screen padding/gap patches. Table primitives await actual tool tables.
- [x] BKB-087: Verify current-view primitive geometry, enabled/disabled size consistency, wrapped row bounds, both themes, local fonts, 14px text, 960/1280/1440 widths, 200% zoom, keyboard/focus and real Electron screenshots. See validation scope; future tool screens require their own checks.

## UX redesign: Graphite workbench

Owner-approved on 2026-11-21 ([decision 0004](docs/decisions/0004-ux-redesign.md),
[plan](docs/UX-REDESIGN.md), [stages](docs/IMPLEMENTATION.md#ux-redesign-pass)).

- [x] Record the redesign decisions and revise DESIGN.md, DESKTOP-DX.md, ELEMENT-INSPECTOR.md and PREVIEW.md. Create monochrome brand assets in `assets/brand/` and set the window title to "Dev Tools".
- [x] BKB-099: Graphite token/base layer, register Geist Sans, semantic Button variants and compact recipes; migrate existing primitives and remove Sticker tokens/fonts once unused. Rendered contrast, geometry, both themes and 960/1280/1440/200% evidence. Delivered: Graphite tokens, Geist/Geist Mono only, header logo, primary/secondary/success/danger/ghost variants on real consumers, 32/36px recipes, accent selection marker, instant state changes. Theme/control checks renamed to `scripts/theme-*-checks.mjs`; `test:desktop` theme, contrast, font, geometry, 960px and 200% checks pass with two pre-existing unrelated failures skipped (Console detail restore after navigation, project switching). Info variant and Start/Stop merging move to BKB-101.
- [x] BKB-100: Workbench shell: header logo and context switcher, grouped icon rail, 24px status bar, drawer and device dock containers, command palette and tool shortcuts, with narrow-width behaviour. Delivered: 40px single-row header with inline compact selects, grouped 208px sidebar (Cmd+B; no icon rail, see DESIGN.md section 7), resizable Console/Network/Re-renders drawer (Cmd+J), resizable device dock hosting Preview from any tool (Cmd+Alt+B), Cmd+K palette, Cmd+1..9 tools, shared Splitter primitive, 24px status bar. Console retention text moved into a History popover (InfoPopover) at the owner's request. Electron evidence at 1440/960 and both themes; `test:desktop` passes with the two BKB-108 steps skipped.
- [x] BKB-101: Copy budget pass on every view; Setup checklist replaces Connections; human error sentences with collapsed raw commands; remove outdated inspector copy. Delivered: tool subtitles removed; Refresh guidance moved to its tooltip (banner only while a refresh is pending, sent or failed); one-sentence empty states with an info-variant Setup guide link; Setup view (Project/SDK/App/Device/Metro checklist, advanced sections in disclosures); device-command errors summarised with raw output under Details; preview, native-log and image Start/Stop merged into one state-following control; limits and shortcuts moved into About popovers; outdated inspector copy removed. Smoke scripts open Setup sections through `openSetup`; `test:desktop` passes with the BKB-108 steps skipped. Disabled-reason tooltips exist for Refresh only; others follow with their owning tasks.
- [x] BKB-102: Terminal-like log stream shared by Console and Native Logs: aligned columns, level badges, inline objects/tables/spans/stacks, ANSI Metro output, repeat grouping without storage merging, token filter, tail follow, keyboard and plain-text copy. Delivered: single-line 28px rows with aligned columns, level badges and tinted error/warning rows, payload preview and span duration, ANSI tones, in-place wrap for the selected row, repeat grouping toggle, gap dividers, `level:/source:/channel:/file:` tokens, tail follow with a "N new" jump, j/k and arrow navigation, c to copy and selectable row text. Structured payloads, tables and stacks stay in the detail pane rather than expanding inline; token chips are not added. Logic is unit-tested in `tests/log-stream.test.ts`; `test:desktop` passes with the BKB-108 steps skipped.
- [x] BKB-103: Connection automation: Connect project detects app IDs and writes `bkb.local.json` with a `.gitignore` offer, `@bkb/sdk/auto` entry, owned `adb reverse` mappings with cleanup, automatic single-runtime selection and reconnect de-duplication. Found 2026-11-21: after device binding, SDK events sent before verification lack a device ID and disappear from Console when that device is selected. Owner request 2026-11-21: the header shows only Project and Device; the runtime follows the selected project and device automatically (including app reloads) and an App selector appears only when that pair has more than one live app runtime. Follow-up 2026-11-21: the Metro selector also hides unless the project has several registered Metros; one Metro is used implicitly for Assets and Refresh. Delivered: Connect project writes `bkb.local.json` (app ID detected from Expo `app.json`, Android Gradle or the iOS project; existing pairings of other projects are never overwritten; file mode 0600) and Setup offers rewrite or "Add to .gitignore" from `git check-ignore`; `startBkb(configuration, ReactNative)` in `@bkb/sdk/auto` sets up logger, inspector with an automatic root view and Refresh; the agent forwards the SDK and registered loopback Metro ports to connected Android devices (never replacing mappings, removing only its own on shutdown); the header shows Project and Device with automatic runtime following and an App selector only when ambiguous; pre-binding events stay visible after verification. Verified end to end on the RN 0.70 fixture on an Android emulator (pairing file written, `adb reverse` added, Refresh available, inspector hierarchy and source from the automatic root, 13 pre-binding events visible). Unit tests: runtime resolution, port forwarding, pairing file. Expo and RN 0.62 `startBkb` runs are not yet verified.
- [x] BKB-104: Device-stream spike on Android Emulator gRPC: discovery-file auth, frame stream, touch/key/text input, `inspectAt` hover hit-test throttling; measure latency in the three fixtures before setting targets. Delivered as a spike in docs/DEVICE-STREAM-SPIKE.md: token auth from the discovery file works; scaled RGB888 streams at about 55 fps with tap-to-visible p50 62 ms / p90 79 ms at 540 x 1204; `sendTouch` about 1 ms; the SDK hit test is 21 ms while the per-call UI Automator origin costs 2.4 s, so hover must use cached origin. Only the RN 0.70 fixture was measured for hit tests.
- [x] BKB-105: Live inspector in the device dock on Android Emulator: Interact/Inspect modes, hover outline, click select, source gesture, component tree with source links, props/style rows, Console and Re-renders cross-links; retire the capture-frame flow. Delivered for the Android Emulator: gRPC live mirror in the dock (vendored proto, scaled RGBA, 30 fps canvas), ordered touch/key input to the bound device, live inspector session with cached origin (hover 10-95 ms, click keeps full validation, about 2.5 s), ancestry list with per-node source, props rows, "Search logs for <file>" and "Re-renders" links. Verified on the RN 0.70 fixture with `startBkb` (3 canvas taps produce the app's 12 events, hover and selection resolve `InspectorTarget.js:6:5`). RN 0.62 and Expo 58 live acceptance and the Re-renders filter by component remain open; other devices keep the capture-frame flow until BKB-106.
- [x] BKB-106: Physical Android backend with a bundled scrcpy server jar and licence notice, then iOS Simulator backend (bundled signed helper, ScreenCaptureKit frames, simulator input) after its own spike; screenshot preview remains the fallback. Delivered: physical Android live mirror and input through the bundled scrcpy server v5.0.1 (Apache 2.0, SHA-256 pinned; H.264 via WebCodecs), verified on the OPPO CPH2239 with the RN 0.70 fixture (12 events from 3 taps, hover 15-28 ms, selection `App.js:41:5`; the temporary APK was removed afterwards); iOS Simulator spike plus a view-only JPEG mirror (about 8 fps) with Inspect. Simulator input (private CoreSimulator HID helper) and ScreenCaptureKit capture need an owner decision; the iOS UI path is verified at frame-loop level only.
- [x] BKB-107: Distribution prerequisites: discover `adb`, emulator gRPC and `xcrun` without the shell PATH, define the bundled helper layout, and open Setup on first run. Signed and notarized `.dmg` output stays BKB-058 under the S11 hold; the owner supplies the Developer ID. Delivered: startup PATH discovery for Android platform-tools with the resolved `adb`/`xcrun` shown in Setup (verified with a launchd-only PATH), the runtime bundle layout with a build-time check (required files and the scrcpy hash) in docs/DISTRIBUTION.md, and first-run Setup that switches to Console when the first app connects. Unit tests in `tests/tool-paths.test.ts`.
- [x] BKB-108: Fix two `test:desktop` failures found on 2026-11-21 that predate BKB-099: the selected Console event's details are not restored after navigating to Connections and back (`scripts/inspection-desktop-checks.mjs`), and `checkProjectSwitching` sees a stale Project selection. Fixed: Console selection is kept in the bounded session view state across tool navigation; the virtual log list ignores zero-height measurements from a hidden list and re-announces its scroll position on resize (a stale window rendered blank rows after closing details); removing the selected project clears it so the remaining project is selected. Smoke checks now search for the older SQL event because Console opens at the newest row. Full `pnpm test:desktop` passes twice in a row without skipped steps; device-dependent smoke scripts were not rerun.

## Managed Metro and Connect

Owner-approved on 2026-11-21 ([decision 0005](docs/decisions/0005-managed-metro.md)).

- [x] BKB-109: One Metro per project: the pairing file stores `metro.port` (saved port, else a registered loopback Metro, else the first free port from 8081 not claimed by another project) and Setup shows it.
- [x] BKB-110: Start/Stop the project's Metro from BKB with the project's Node version (nvm, fnm, Volta, asdf, Homebrew), output in Console, attach to a Metro already on the port, stop on quit. Delivered: Setup Metro row with Start/Stop and status; verified on the RN 0.70 fixture (Node 16.20.2 from .nvmrc, running in 1-3 s on port 8081, banner lines in Console, endpoint registered automatically, Stop and quitting BKB end the process group). Expo start is implemented but not yet run.
- [x] BKB-111: Connect: start Metro when needed and launch the installed development build on the selected device pointed at it (Android debug host or Expo dev-client link; Simulator launch argument or link). Delivered: header Connect (selected device, or the only connected one) starts or attaches Metro, waits until it is ready, then launches the installed build: Android RN CLI through the debug_http_host preference (other preferences kept) and `adb reverse`, Expo dev clients through the `exp+<slug>` link, Simulators through `-RCT_jsLocation` or the link. Console now shows Metro output with the selected runtime and events from runtimes without a device ID. Verified on the emulator: RN 0.70 (launched in 6 s, SDK runtime after 36 s with a cold bundle) and Expo 58 (Node 22.17.0, runtime after 33 s). Simulator launch is implemented but not run.
- [x] BKB-112: Build & install the development app on the selected device through the project's own run-android/run-ios (or expo run) with output in Console. Delivered: command palette and Setup action; Metro starts first, then `expo run:*` (Expo), `run-ios --udid` (RN CLI Simulator) or `android/gradlew installDebug` with `ANDROID_SERIAL` (RN CLI Android, because older CLIs build every variant when given a device); output streams to Console on the `build` channel and Connect opens the app after success. Connect reads "Building…" meanwhile. Verified on the emulator after uninstalling each app: RN 0.70 (installed, SDK runtime after 13 s with warm Gradle; first run 154 s) and Expo 58 (installed in 24 s, runtime after 28 s); the attached phone was not touched. Simulator builds are implemented but not run.
- [x] BKB-113: Window: larger default (90% of the work area, capped 1760×1100) and minimum (1280×800, clamped to the display); remember size and position. Verified in the real app on a 2560×1313 work area: opens at 1760×1100, minimum 1280×800, a resized and moved window reopens at the same bounds. Small-display clamping and the off-screen fallback are covered by unit tests only.
- [x] BKB-114: Shell: sidebar without Preview, full-height right device panel, minimize and "Device preview" switch, persistence, streaming stops while closed, Connect opens it. Delivered: the sidebar no longer lists Preview; the right device panel (full height beside the workbench) opens from a header toggle, Cmd+Option+B, the command palette and a successful Connect, closes with its × button, and its open state and width are saved with the view preferences; Preferences has a Device preview switch that removes the panel and its toggle. The live stream stops when the panel unmounts. Verified in the real app on the Android emulator: toggle, persistence across a reload, the switch, and Connect opening the panel. The panel still shows the old binding controls until BKB-115, so live streaming after Connect was not exercised here. Smokes now run with BKB_WINDOW_MIN=0 and BKB_DEVICE_DISCOVERY=0 so results do not depend on the window minimum or attached devices.
- [x] BKB-115: Device panel content: top bar, Reload with Cmd+R, Inspect toggle, "⋯" menu, inspector-not-active block, automatic binding after Connect. Delivered: one bar (device and app, Reload, Inspect, the "⋯" menu with manual verification and About, close), the header Refresh button is gone, an "Inspector is not active in this app" block with Copy setup, a Reload app palette entry, and BKB verifies the selected app process by itself once per runtime and device (independent of the panel). Verified in the real app on the emulator with the Expo fixture: Connect opens the panel, the app was bound automatically 13 s after Connect, the live screen streams, the inspector block and the menu render. The refresh smoke passes with the Reload button in the panel, including the Cmd+R path. Not verified: Reload enabled on a real app with a reload callback in the new panel (the Expo fixture has none), Inspect with a real inspector, a physical phone, and Native Logs with the preview switched off (the binding hook sits above the panel, covered by unit tests only). While checking, BKB gave the project Metro port 8081 although another server held it on the IPv6 wildcard; fixed in af4d914.
- [x] BKB-116: Compact header, simpler command trigger, header as title bar. Delivered: a 48 px header that is also the macOS title bar (hiddenInset, window buttons inset, drag region with every control excluded), labels removed from above the selects, a small search-and-keycap command button and the panel toggle; the Device placeholder is hidden rather than disabled so tools and tests can reset to no device. Verified: measured 48 px in the real app, main and refresh smokes pass, unit tests pass. Not verified: the window buttons' exact position on screen (an OS screenshot of the window was not available here), a Windows or Linux window, and dragging the window by the header.
- [x] BKB-117: Plugins sidebar group with three-state markers and setup page (Re-renders). Delivered: a Plugins group with Re-renders (moved out of Runtime data); a check when a connected app reports the plugin, a small Setup label when a connected app does not, nothing while no app is connected; the status is read only from the app's negotiated capabilities; opening a Setup item shows install, Babel option and Restart Metro steps with copy buttons; the nav button keeps its plain name and exposes the status as a description. Verified in the real app on the emulator in both states (check with the plugin, Setup page after removing it) and by unit tests for the state rules; the renders, context, network and main smokes pass. Not verified: the unknown state in a screenshot (checked by count: no markers before connecting), and the page on a project without the SDK.
- [x] BKB-118: Repair the stale desktop smokes (context, network, asset-explorer and others that select Metro or Unbound) and record decision 0006. Delivered: the device-free desktop smokes (main, context, asset-explorer, network, renders, storage, images, collectors, registry, pairing, assets, metro, source-console, refresh) pass again against the current UI. Two behaviors changed with them: a chosen or auto-followed runtime that disconnects stays selected so its retained history is readable (the App selector then lists it as disconnected), and a selected project that is removed moves the selection to the one that remains. Spec text in docs/SAVED-CONTEXT.md and decision 0006 record both. The 200% zoom checks in storage, images and assets now require only horizontal reflow, because a viewport under 600 px tall scrolls vertically by design. Not run: the four device smokes (preview, element-inspector, inspector-editor, inspector-acceptance) need BKB_ANDROID_SERIAL and a foreground fixture app and still follow the retired screenshot flow; see BKB-127.
- [ ] BKB-127: Rewrite the device smokes (preview, element-inspector, inspector-editor, inspector-acceptance) for the live device panel: automatic binding, Inspect toggle, no capture frame.
- [x] BKB-119 (part): SDK spikes. Done and written up in docs/SDK-SPIKE-RESULTS.md: Babel caller and dev detection, Jest safety, Babel on `node_modules`, config `require` dependency tracking, missing config, plugin-list cache behavior and release bundles, on RN 0.62 and Expo 58. Go for BKB-121. Carried into BKB-121, BKB-123 and BKB-124 as their first step: RN 0.70, AsyncStorage and `expo-image` detection, asset registry path, inspector wrapper composition, overhead, Android build types, OkHttp and Fresco, Expo Router entry and console duplicates.
- [x] BKB-120: Rename @bkb/sdk to @bkb/core. Delivered: package name, artifact name (`bkb-core-0.1.0.tgz`), imports in the desktop snippets, scripts, fixtures (App, ImageScenario, package.json, locks, iOS Podfile path) and setup documents. The directory stays `packages/sdk`. Historical records (this file's earlier entries, decisions, the plan, recorded compatibility evidence) keep the old name. The fixtures were reinstalled from the new archive and bundle for RN 0.62, RN 0.70 and Expo 58; iOS pods were not reinstalled.
- [x] BKB-121: @bkb/core/register and @bkb/core/babel, bkb.config.json, release bundle without token. Delivered: `@bkb/core/register` (starts the logger, inspector and Reload from the injected project configuration, warns when the Babel plugin is missing, stays quiet in release), `@bkb/core/babel` (acts only for a Metro development bundle, requires the config file and listed plugins by absolute path resolved from the project root, also adds source metadata), `getLogger()`, `bkb.config.json` replacing `bkb.local.json` with an automatic rename and a notice, a Setup warning when git tracks the file, the three fixtures set up with the Babel plugin and the first import, and `pnpm test:core-setup`. Verified: `test:core-setup` on RN 0.62, RN 0.70 and Expo 58 (dev bundle carries the configuration; release bundle and a Jest-style transform do not; a missing config file still builds). End to end on the Android emulator with the Expo fixture: Connect, automatic binding, the app reports its inspector and reload callback, Reload replaced the runtime, and the console shows `[BKB] active: inspector, reload`. Not verified: Inspect hover after this change (an Expo dev menu covered the app), RN 0.62 and 0.70 on a device, the Expo Router entry, and iOS. Fixture package locks still hold the previous archive hash; they are refreshed at the end of the SDK work (BKB-126).
- [x] BKB-122: Extract @bkb/plugin-renders, enabled through bkbPlugins. Delivered as a thin package (`packages/plugins/renders`, built by `pnpm build`, packed by `pnpm test:sdk`): listing `'@bkb/plugin-renders'` in `bkbPlugins` registers the render observer with the logger; release builds never load it. Deviation from the plan: the observer implementation stays in `@bkb/core/renders` (the package loads it at run time) instead of moving; moving it would duplicate shared helpers and rework the artifact checks for no change in behavior. Verified on the Android emulator with the Expo fixture: with the plugin listed the app reports Re-renders (limited: observer registered); after removing it from the Babel options, restarting Metro through BKB and reloading, the app reports it unavailable.
- [ ] BKB-123: Component-level Images, AsyncStorage and asset registry without developer code; Console and Network duplicate rules. Part 1 done: `@bkb/core/register` also installs console capture and JS fetch/XHR network capture (each with a Babel option switch, `console: false`, `network: false`), and Console hides Metro's copies of the app's console calls (` LOG  message` lines) while the SDK's console capture reports for the project. Verified on the Android emulator with the Expo fixture: the app reports network capture (limited, JS fetch and XHR), the SDK and Metro both carry `BKB fixture mounted` and Console shows it once; unit tests cover the line recognizer. Not yet: AsyncStorage detection, asset registry, image components, and the native-versus-JS network duplicate rule (it arrives with BKB-124). Part 2 done: AsyncStorage and the image components start with register too. The Babel plugin detects the installed `@react-native-async-storage/async-storage`, `react-native` and `expo-image` (by resolving them from the project root and reading their versions) and register opens the Storage and Images connections (`<app> Storage`, `<app> Images`), with `storage: false` and `images: false` switches; the plugin also routes `Image`, `ImageBackground` and `expo-image` JSX through the existing automatic wrapper. The desktop treats these connections as providers: they are not offered as apps, and the Storage and Images tools use the project's provider connection without an app choice. Verified on the Android emulator with the Expo fixture: both provider connections appeared with no developer code, the App selector stayed hidden, Storage listed `async-storage / Application (2.2.0)`, Images listed `react-native-image 0.88.1` and `expo-image 58.0.18`, and the bundle contained the automatic image wrapper for a temporary `<Image>` file. Later verified (see BKB-127 follow-up): Images and Storage with real data. Not verified: the pnpm layout. Part 3 done: the asset registry registers itself. The Babel plugin resolves the bundler's registry module (`react-native/asset-registry`, else `react-native/Libraries/Image/AssetRegistry`) from the project root, and register opens a connection named `<app> Assets` that reports the images already registered and every later one in batches of 20 (`assets: false` switches it off). Verified: unit tests with a fake registry, and `test:core-setup` shows the dev bundle carries it on RN 0.62, RN 0.70 and Expo 58. Not verified: the entries appearing in the desktop's asset list on a device. The native-versus-JS network duplicate rule arrived with BKB-124.
- [x] BKB-124: Native Android requests and image layer A with the release no-op proof. Delivered: an autolinked Android library in `@bkb/core` (`android/`), real only in `debug` and an empty stub in `release`, `debugOptimized` and fallbacks; it wraps React Native's shared OkHttp client factory (the networking module and Fresco both use it) and `@bkb/core/register` subscribes when the bridge exists (`nativeNetwork: false` switches it off). Duplicate rule: requests tagged with an `Integer` id by the networking module are skipped (the JS hook owns them). The fixtures no longer carry manual native wiring. `pnpm test:release-noop` passes for RN 0.70 and Expo 58 on an emulator: real classes only in debug, no BKB manifest entry, no BKB marker in the release bundle, and the release app runs with no BKB output; `debugOptimized` checked by hand on Expo. Verified on the RN 0.70 debug build: an `<Image>` request produced a native event, a JS `fetch` produced none. Found while building: autolinking reads the manifest `package` and (RN 0.88) a regex over build.gradle, so the library keeps its package class in the main source set and avoids the word pattern in build.gradle; Expo caches the autolinking list, so an existing app needs `android/build/generated/autolinking` removed once. Not verified: RN 0.62 (no library build tried), Fresco image load seen in the Images tab, custom build type error text, pnpm layout, and the old `test:network-native` probe after this change.
- [x] BKB-125: Automatic --reset-cache for a BKB-run Metro when Babel configuration changes; Restart Metro. Delivered: a fingerprint of every Babel config file, the `babel` key of package.json and whether bkb.config.json exists; BKB clears Metro's transform cache (`--reset-cache`, Expo `--clear`) on the first start and whenever the fingerprint changed, says why in Console, and Setup has a Restart Metro button that clears the cache on request (it refuses a Metro BKB did not start). Verified in the real app with the Expo fixture: first start cleared, an unchanged restart did not, a Babel config edit did, and Restart did; the same flags are unit tested for the RN CLI. Not run: the RN CLI Metro in the real app, and Restart Metro through the button (the same agent command was driven directly).
- [x] BKB-126: SDK README rewrite, decision 0007 and documentation updates. Delivered: the README opens with the two-touch quick start and a table of what starts by itself, with the older explicit API under Advanced; decision 0007; the rule about coupling the SDK to storage and image libraries revised in AGENTS.md and docs/DEVELOPMENT-TOOLS.md; the fixtures' package locks refreshed from the current archives. The setup sections of docs/RENDERS.md, IMAGES.md, STORAGE.md, NETWORK.md, CONNECTIONS.md and DISTRIBUTION.md now lead with the automatic setup and keep the explicit API as an advanced path.
- [x] BKB-127: Device smokes for the live panel and the end-to-end review. Delivered: the preview, element-inspector, inspector-editor and inspector-acceptance smokes open the panel from its header toggle and choose the app runtime among the provider connections (`isAppRuntime`); the stale Start/Verify navigation, JSON-style prop text and the color-mix contrast parsing were fixed; probes reverse ports through `reversePort`, which accepts the mapping the agent already made; `pairFixture` keeps the original pairing file before the agent rewrites it. The network probe now checks the automatic capture and its native mode was removed (it asserted the opposite of the duplicate rule). A real defect found by it: Expo's fetch was reported by both layers, so the SDK drops a native request when a JavaScript request with the same method and URL is in flight (JavaScript wins). Run on the Android emulator (Expo 58): preview, element-inspector, inspector-editor, inspector-acceptance, network (also RN 0.70), collectors, refresh, renders pass. Follow-up: `test:images-native` now uses only plain JSX and the automatic setup and passes on RN 0.62, RN 0.70 and Expo 58 (image loads, failed/changed/unmounted loads, cache hits, source locations, reload isolation); `test:storage-native` passes on Expo and also reads the 1000 real keys through the SDK's own AsyncStorage connection; `test:sdk-native` passes on Expo (its console-lifecycle assertions moved to unit tests and the CDP duplicate assertion became the desktop's duplicate rule). Defects found and fixed by them: the automatic image wrappers and `register` held separate copies of the integration (the state now lives on the global object, so loads were never recorded before), and the provider did not report `babel-jsx` instrumentation. `test:sdk-native` on RN 0.70 passes only with `BKB_CDP_CHECK=skip`: the SDK part works, but Metro 0.72 advertises no debugger target (`/json/list` is empty), so the CDP check times out. This was already the case before this work (earlier rn-070 runs passed only with the check skipped); the CDP capture through Metro on RN 0.70 was never verified. Not run: iOS probes, the phone probe.
- [x] BKB-128: Connect no longer attaches to another project's Metro and installs a missing app. Found in a screen recording: the saved Metro port (8081) was answered by another project's Metro, BKB attached to it as an external Metro, and the app showed "Unable to resolve module ./index" in the emulator. Now the agent compares Metro's `X-React-Native-Project-Root` header with the project root; on a mismatch it picks a free port, saves it in `bkb.config.json`, says so in a notice and starts the project's own Metro (a Metro for the same project is still attached). When the development build is not installed on the device, Connect runs the build and install, then opens the app (a second miss after a build fails with a clear message). Verified on the Android emulator with the RN 0.70 fixture: with 8081 held by another project's Metro, Connect moved to 8082 and all four runtimes connected; after uninstalling the app, Connect built, installed, opened and connected in about 15 s (warm Gradle cache). Not verified: a cold Gradle build, Expo `run:android`, iOS Simulator, and the desktop UI path (the agent commands were driven directly).
- [x] BKB-129: Compact Console toolbar. Delivered: one row with search, Level, Source, Channel and a filled red Clear logs button (icon, then label; icon only under 520px); the Console title row, History, Pause view, Group repeats (now always on) and the event count are gone; the selects share the width equally below 900px and stack under 520px (container queries); Clear logs empties the view only, per scope for the session, and the agent keeps its history. Verified in the real app at three widths and with the collectors and desktop smokes. Not run: the other smokes.
- [x] BKB-130: Live preview and inspector redesign. Delivered: the device panel header is an Interact | Inspect segmented control, the "⋯" menu, an icon-only blue Reload and close; the "Device and process binding" and "About the preview" blocks, the device name line and the status text above the screen are gone; the screen fills the pane in a rounded bezel with an accent frame and crosshair in Inspect mode; a pill of Back, Home, Recents and App drawer buttons sits under it (emulator over gRPC keys, phones over scrcpy keycodes, the drawer as a swipe up); a phone-shaped placeholder with a spinner stands in until the first frame. Inspector: the session is prepared once when the screen appears (mode switches no longer reload it), Command-click (Ctrl-click elsewhere, now the default source gesture) opens the editor, a plain click pins the outline, "Inspection cancelled" shows when Inspect is left. Click-to-editor went from about 2.1 s to about 100 ms on the Android emulator: the slow part was reading the screen origin from the device on every click (now cached and refreshed in the background), and inspector commands are serialised because the agent allows one per app (a hover in flight made the click fail as "already pending"). Verified in the real app on an emulator (RN 0.70 fixture): mode switches, hover box, Command-click to a stand-in editor, navigation buttons enabled, placeholder styling. Not verified: physical phones (scrcpy keycodes), the App drawer swipe on a gesture-navigation home screen, iOS Simulator (view only), and the other smokes.
- [x] BKB-131: Compact event detail. Delivered: one header row with the level spelled out (Info, Warning, Error, Debug), Copy logs (copies only the log content), Jump to code (resolves the call site and opens the first frame in the editor, replacing "Source locations") and a close icon; the event name and log content sit in one soft block (padding, no border) and a compact metadata grid (channel, source, device name, process) follows; the runtime id row is gone; narrow panes keep a Back button. Verified with the source-console and collectors smokes (the former was rewritten for Jump to code). Not run: the other smokes.
- [x] BKB-132: Jump to code for logs written in app code. The SDK now adds a `bkb.stack` tag (call-site frames, grouped by file, under 500 characters) to every captured log except its own `bkb.*` channels, and the desktop resolves the first frame outside `node_modules` and `@bkb/core` through Metro's source map and opens it; logs written by the SDK, Metro or a library report that instead of opening something wrong. Verified on the Android emulator (RN 0.70 fixture): `logger.log` opened `App.js:29:15`, `console.info` opened `App.js:37:17` and the SDK's own `[BKB] active` log opened nothing and said why. Cost: one `new Error().stack` per log call in development builds. The button now resolves the call site as soon as the event is selected, so it is disabled (with the reason as its tooltip) for logs the app's own code did not write, and a click opens the editor in about 70 ms. Console empty states use a shared EmptyState primitive: "No logs yet" (what to do next), "No native logs yet" and "No matching logs" with Clear search and filters. Not verified: Expo, JavaScriptCore on RN 0.62, release builds (the SDK does not run there), Hermes bytecode stacks.
- [x] BKB-133: Console detail as an accordion in narrow panes. With the device panel open (pane under 900px) selecting a log opens its detail inside the list instead of a view that hides the list, so the "Back to Console" button is gone. The accordion opens away from the nearer edge: a row in the upper half expands downward, one in the lower half expands upward and the scroll position moves by the detail's height so the row stays under the pointer; clicking the row again, the close icon or Escape closes it and returns focus to the row; while it is open new logs do not pull the view to the bottom. Wide panes keep the split view. Also: Reload shows only its icon when the device panel is narrow, and the blue fill was darkened to reach 4.5:1 contrast. Verified in the real app on an emulator (top row opens down with the row unmoved, bottom row opens up fully inside the viewport with the row moved 8px, Escape closes) and with the desktop, context, collectors and source-console smokes (the narrow-detail steps were rewritten). Not run: the other smokes.
- [x] BKB-134: Native Logs starts by itself when the view opens for a connected app and device (one attempt per app/device pair), without the Verify/Unbind/Refresh/About toolbar; the empty state shows the status. Console empty state: larger icon, roomier gaps, one-line steps, no Setup guide button. The side detail pane keeps a 420px minimum width. The log detail shows only the raw payload for every kind. Verified by typecheck, lint and unit tests only.
- [x] BKB-135: Connect opens the device panel at once with a view-only live mirror of the device (before an app is bound), and a floating progress card shows the stages (Metro, optional build with its latest output line, open the app, wait for the app to connect), elapsed time, a green Connected state and a red failure state with Retry and Open Console (60s connect timeout). Verified: unit tests, preview smoke (screenshot path), the card rendered in all four states in light theme. Not verified: the mirror and card in a real Connect run, dark theme, iOS.
      Plan and decisions: docs/WORKBENCH-AND-SDK-PLAN.md.

## Zustand and React Query plugins

Owner-approved on 2026-11-24; SQLite taken out on 2026-11-25 ([decision 0008](docs/decisions/0008-state-plugins.md), [plan](docs/STATE-PLUGINS-PLAN.md)).

- [ ] BKB-136: Spikes for the state plugins, written up in docs/SDK-SPIKE-RESULTS.md. Part 1 done (Node only, no device): call-site wrapping transform, Zustand action labels on v3/v4/v5 with immer and persist, Refetch/Invalidate behaviour with `exact: true` on React Query v3/v4/v5, and the expo-sqlite and op-sqlite API shapes (SQLite has since been removed from the plan; the findings stay in the spike document). They changed the design: no import redirect (call-site wrapping for Zustand and React Query), Refetch refused without a `queryFn` and for disabled queries and sent with `cancelRefetch: false`. Not yet: the transform inside Metro (pnpm layout, Expo Router, cache reset), React Query call sites on Hermes, React Query v3 on RN 0.62, diff overhead.
- [x] BKB-137: ValueDiff primitive; RenderDetail's before/after list migrated to it (its first real consumer). Delivered: `ui/ValueDiff.tsx` (built on DataTable, same caption, headers and classes), its types in `ui/diff-row.ts`, and `renderChangeRows` (pure, unit tested) replacing RenderChanges' own table and RenderValue. Verified: typecheck of the three desktop/node configs, ESLint, dependency-cruiser, Prettier, `tests/render-change-rows.test.ts`, and a server render of ValueDiff showing the same table name, scoped headers, path/note cells and Truncated/Redacted/omitted values as before. Not verified: the Re-renders desktop smoke, themes, 14 px and 200% zoom in a real window. The smoke already fails on a clean tree: it called `createLogger` in the old option shape (fixed in this change) and then stops in `chooseRuntime`, which looks for an "App / runtime" select the header no longer labels that way. Other smokes use the same old `createLogger` shape and were not run.
- [x] BKB-138: Zustand, SDK side. Delivered: `@bkb/plugin-zustand` (bounded `diffState` to three levels and twenty paths with credential-like keys never opened, action labels including nested and async actions, `trackStore`, a global event hub with a bounded backlog), the Babel `bkb.wrap` call-site rules (`packages/sdk/wrap.cjs`, rules read from a listed plugin's package.json, one helper per rule, project files only, development only), the `@bkb/core/plugin` subpath, and one owner each for the sensitive-key rule (six copies replaced) and the value preview (Re-renders now uses it). Verified: 35 plugin tests (zustand 3.7.2, 4.5.7 and 5.1.0 through `zustand/vanilla`, with `immer` and `persist` on 4 and 5), `pnpm test:wrap-babel` through the real Babel plugin, a packed install of both tarballs in a consumer (imports resolve, the installed Babel plugin wraps a `create` call), typecheck, ESLint, dependency-cruiser, Prettier and all 380 unit tests. Not verified: inside Metro and on a device (pnpm layout, Expo Router, cache reset, Hermes), `trackStore` with `persist` writes the state once more when it patches the actions, no `BkbPlugin.start` yet (it ships with the channel in BKB-139). `pnpm test:sdk` fails on a clean tree too: `resolveConnection` (commit e7211ba) reads `options.config` even when the SDK is disabled, which the artifact check's throwing accessors reject; not changed here.
- [x] BKB-139: Zustand end to end, events only. Delivered: the reserved channel `bkb.state-stores` (protocol `plugin-channels`, zod `storeUpdateSchema`, twelve changes per update), the `stateStores` capability and the hello `plugins` field, `LoggerExtras.pluginProviders` (the logger sends each provider's events on its channel), the Zustand plugin's provider, agent validation per channel, Console kept clear of the channel (filter, Clear and Pause), the row builder (`stateStoreRows`: identical updates in a row fold into one `×N` row; `changeSummary` says each change in a line), the Zustand tool (search, store select, Clear, list following the newest update, detail with ValueDiff showing Added/Removed in words and None for a missing side, an async-action note, the creating call's file and line), a `timeline` layout for the shared DataTable, a data-driven PluginSetup and one plugin table (`plugins.ts`) behind the sidebar marker, the setup page and the tool. Verified: `tests/state-stores-session.test.ts` (real zustand 5 store, real SDK logger and agent: backlog before connect, redaction, capability, invalid payloads dropped, Console Clear and Pause skip the channel, nothing sent after disconnect), row and summary tests, typecheck, ESLint (80-line rule included), dependency-cruiser, Prettier and all 437 unit tests, and `pnpm test:zustand-desktop` in the real Electron app (list, folding, detail, filters, empty states, Clear, both themes with rendered contrast and no text under 14 px; screenshots in `.bkb-local/evidence/zustand-desktop`). Not done or not verified: Jump to code for a store (needs its own IPC like the other tools), a Pause control (plugin channels have no capture layer), the list uses the shared DataTable rather than the Console log-row recipe, 200% zoom, narrow widths and the device panel open, a real app through Metro and on a device (pnpm layout, Expo Router, Hermes), the plugin sidebar marker with several runtimes. The older desktop smokes remain stale (see BKB-137).
- [x] BKB-140: `@bkb/plugin-react-query` and the React Query tool, end to end. Delivered in four parts. Logic: `formatQueryKey`, `QueryWatcher` (transitions read from state differences so react-query 3 works; v5's failure-invalidation is not reported as an invalidation), `MutationWatcher`, and `runQueryAction` with its guards (Refetch refused without a queryFn, with every observer disabled, while fetching and for a missing query; sent with `cancelRefetch: false`). Events: the package (`bkb.wrap` rule for `new QueryClient`, README, declarations, build and pack wiring), `trackQueryClient` (queries, mutations, and `QueryCache.onFocus`/`onOnline` reported then carried out), `row` events with each query's current state, the `queryCache` capability and channel `bkb.query-cache`, `@bkb/core/plugin` (renamed from `preview`; shared `createEventHub`, `TrackMeta`, `previewValue`, `snapshotValue`). Control channel: `PluginProvider.handleCommand`, `PluginControlChannel`, the agent's `PluginControl` (exact current runtime, one socket, random request id, five second deadline, at most eight pending, rejected on disconnect), the `plugin` agent command, `bkb:plugin` IPC, `window.bkb.pluginRequest`; commands refetch, invalidate, read-data and resync. Desktop: the React Query tool (Queries list and Timeline, status filter, search, Clear that asks the app to resend the cache, a detail with Refetch and Invalidate that say why they are disabled, the data in the new ValueTree, recent events), the `Idle` status (a query with no data is no longer shown as Fresh), the `timeline` DataTable layout reused. Verified: tests on react-query 3.39.3, query-core 4.44.0 and 5.108.4 for the logic (49), tracking (15), commands (21), plus the control channel and registry (11), a real SDK-to-agent session for events and one for requests through a real socket, the Babel rule for all three import sources, typecheck, ESLint, dependency-cruiser, and all 501 unit tests; and `pnpm test:react-query-desktop` in the real Electron app (list, data tree with credentials redacted, Refetch and Invalidate re-running the app's queryFn, disabled buttons with reasons, timeline, filter, Clear keeping the cache, both themes with rendered contrast and no text under 14 px; screenshots in `.bkb-local/evidence/react-query-desktop`). Found and fixed on the way: a watcher bug that compared a new query with a stale copy, and the ValueTree losing its fold markers under flex layout. Not done or not verified: Jump to code for a query (no call-site capture yet), a real app through Metro and on a device (pnpm layout, Expo Router, Hermes; react-query 3 on RN 0.62), 200% zoom, narrow widths and the device panel open, the InspectionPane's fixed 600 px height cuts a long detail (it scrolls; shared with the other tools), several clients in one app in the UI.
- [ ] BKB-141: Plugin READMEs, docs/PLUGINS.md, DESIGN.md Plugins group and the two tools, decision 0008 updated with what shipped.

## Deferred profiling tasks, outside current delivery

The following IDs preserve historical proposals; they are not scheduled, completed,
reused by replacement features, or required for release:

- BKB-018: CPU/heap and physical-device energy feasibility.
- BKB-044: Profiler recording lifecycle and raw profile artifacts.
- BKB-045: React commit/duration/call-tree profiling.
- BKB-046: Runtime CPU/heap profiling.
- BKB-047: Native process-memory metrics.
- BKB-048: Profile charts/workload validation.
- BKB-049: Android battery/energy capture.
- BKB-050: Apple Instruments/Power Profiler capture/import/export.
- BKB-051: Energy views and device recording locks.
- BKB-052: Physical energy trace validation.

See [the archived plan](docs/archive/PROFILING-PLAN.md). A new scope request is
required to reactivate this work.

## Other later work, outside the current delivery

- Predefined Redux, SQLite, and AsyncStorage custom logging adapters and time travel.
- Storage writes/deletes/clear, predefined MMKV/SQLite/secure-storage inspection.
- Third-party image component adapters and APK/IPA/native-library size analysis.
- Windows/Linux desktop packages and full physical-iOS preview mirroring.
- Request mocking, TLS proxy/certificate tooling, and cloud build orchestration.

Expo Go has no implementation or compatibility backlog.

## Current handoff and owner hold

BKB-014/016 are reconciled against existing execution evidence. BKB-017 now has
passing physical Android binding/log proof within the recorded phone/fixture scope. Await the owner's instruction before starting further work. S11/BKB-053 is
specifically held, not an automatically authorized next step.

S9 is delivered by explicit owner priority. BKB-089 through BKB-093 cover the primary
Asset Explorer; S7 remains Bundle Analysis. BKB-094 through BKB-097 have evidence in
the three approved Android fixtures. BKB-098 Refresh is delivered.

S3 identity, Android/Simulator binding, pairing, retention, saved context and automated
routing verification are delivered within their recorded limits. BKB-027 through
BKB-030 SDK contracts, bounded transport, production guards and console fallback
are delivered. BKB-034/035 add Console source navigation, project editor overrides and
multi-project/failure acceptance. BKB-036 adds periodic Android/Apple Simulator
preview with verified process ownership and explicit lifecycle controls. See
[Preview](docs/PREVIEW.md) and compatibility/preview-verification.json. BKB-038 source
navigation, desktop zoom and Android/Simulator orientation acceptance are delivered.
iOS automatic orientation uses the optional BKBInspector pod. See
compatibility/inspector-editor-verification.json. BKB-039 acceptance is delivered in
the approved Fabric/Paper/legacy fixtures; see docs/INSPECTOR-ACCEPTANCE.md for scope
and renderer limitations. BKB-040 global fetch/XHR capture is verified in the three
Android fixtures. BKB-041–043 complete the scoped Network workbench, bounded
previews/timing and optional Android native metadata path. See docs/NETWORK.md
for setup and the per-API/platform limits.
BKB-037 inspect mode now provides modern Paper/Fabric and legacy point selection,
hierarchy, bounded props and source metadata. See docs/ELEMENT-INSPECTOR.md.
Physical Android preview/inspection still needs phone verification.

Do not add profiling, diagnostic export, deferred Buoy extras or fixture projects.
BKB-079 through BKB-083 close S10 for the approved Android fixtures. S11 starts
with BKB-053 only after the owner releases the hold. Existing wrappers/artifact evidence does not establish
all revised DX gates or continuous RN/Expo compatibility.
