# BKB

A standalone Electron debugging workspace for React Native and app-specific Expo
development builds. The implementation is in progress.

The current application provides a separate local agent, project registration,
generic SDK log/table/span capture, Metro runtime-console attachment, device
discovery, searchable log details, an Assets/bundle-size workbench, optional RN/Expo Images capture, read-only Storage, Re-renders diagnostics, and System/Light/Dark themes. Pairing
currently listens on loopback only. Device discovery alone is not proof of native process binding; verified binding
coverage is described in the tool-specific documentation.

Native logs, preview/element inspection, Network and Re-renders have scoped
implementations; broader platform coverage and release hardening remain tracked work. Diagnostic history is temporary and bounded;
user-facing export and cross-restart history persistence are excluded. All profiling is excluded for now. Expo Go and
predefined custom logging adapters remain excluded. See the revised
[feature inventory](docs/PLAN.md) and [replacement tool plan](docs/DEVELOPMENT-TOOLS.md).
S7 artifact analysis and S8 explicit-wrapper Images are verified baselines.
The remaining [desktop alignment plan](docs/DESKTOP-DX.md) covers visual Asset
Explorer, retained Bundle Analysis, automatic Images where proven and shared
list/detail inspection. Shared inspection panes and guided setup are implemented
with Sticker styling. Console has replaced the Logs label and combines
JS runtime, Metro and custom SDK events; Native Logs names separate native-app output.
[Preview](docs/PREVIEW.md) provides periodic Android and Apple Simulator screen capture,
with verified device/process binding and Start/Pause/Stop controls. Optional [element inspection](docs/ELEMENT-INSPECTOR.md) adds native view selection,
hierarchy, bounded props and configurable navigation to the selected component’s source.
Android and iOS Simulator landscape inspection have native verification; iOS automatic
orientation uses the optional BKBInspector pod. Physical Android capture uses the
ADB route but has not been verified on a phone.
Toolbar [Refresh](docs/REFRESH.md) targets one SDK runtime or broadcasts to the selected
Metro, with a saved shortcut and explicit scope/status.
Assets automatically discovers the selected Metro bundle’s referenced assets and
measures authorized files, with visual browsing, image/font previews, filters and
duplicate/source details. Refresh updates the list; the entry is detected (monorepo
aware for Expo) and the platform follows the selected device. Bundle Analysis is a separate sidebar destination
retaining S7 artifact import/generation and comparisons for later product review.
Automatic application-JSX RN/Expo Images capture is implemented with public callback
wrappers and an optional Babel plugin; dynamic/dependency paths remain explicit
fallbacks. Console and explicit Metro bundle output are implemented, with verified Android Native Logs;
Simulator Unified Logging is verified for RN 0.70/iOS 18.5 with explicit limits. See [collector setup](docs/CONSOLE-NATIVE.md).
S9 [read-only Storage](docs/STORAGE.md) is implemented with optional AsyncStorage and
project-defined providers, on-demand values and privacy/copy guards. S10
[Re-renders](docs/RENDERS.md) provides committed counts, before/after changes,
ranked instances, source navigation and an opt-in native overlay. Its
[three-fixture Android acceptance](docs/RENDERS-ACCEPTANCE.md) is complete; wider
platform/version coverage retains explicit gaps. Default native probes no longer
collect React durations, CPU, heap, native memory or energy. Earlier captures remain
historical evidence; the generic SDK log/table/span contract is unchanged.

Internal [diagnostic protocol contracts](docs/DIAGNOSTIC-PROTOCOL.md) now define
bounded Assets/Images/Storage/Re-renders messages, capability reports and ownership
checks. Images now has scoped provider negotiation, capture dispatch and a runtime panel. Storage dispatch and verified Android/selected-Simulator binding are implemented; Re-renders uses authenticated exact-runtime controls/events and bounded temporary history.
See [Assets usage and verification](docs/ASSETS.md) for import, generation and comparison.

Android feasibility probes now cover RN 0.62/JSC, RN 0.70/Hermes, and an Expo 58
development client running RN 0.88.1/Fabric. These observations do not establish
support for every version or feature. See [S2 findings](docs/S2-FEASIBILITY.md).

## Run locally

Use Node 22.17.0 and pnpm 10.27.0, as pinned in `.nvmrc` and `package.json`.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

`pnpm dev` builds once, then keeps running: edits to the UI (React, CSS) appear in the
open window without a reload (Vite hot module replacement, port 5173, `BKB_DEV_PORT` to
change it), and edits to the main process, preload or agent restart Electron by
themselves. Edits to `packages/sdk` or `packages/protocol` code used by the renderer also
hot-update; SDK output (`packages/sdk/dist`) still needs `pnpm build`. `pnpm start`
launches an existing build without the dev server.
Electron downloads its platform binary on initial use if it is not present.

In Connections, choose an application folder with a `react-native` dependency.
Use Copy SDK setup and install the packed SDK in that application, or attach an
already-running Metro endpoint. BKB does not run application scripts on registration.
Read [the SDK guide](packages/sdk/README.md) for the API and Android reverse-port setup.

## Source navigation settings

Preferences > Source navigation provides a configurable gesture (default scroll-wheel
click), keyboard alternative, and editor selection: VS Code, Cursor, Windsurf or custom.
Save applies settings across projects and restarts. Recording, a binding test area,
and restore defaults are available. Preview now provides element inspection; editor
actions in that panel remain pending. A separate Android feasibility probe retains
its earlier inspector-to-editor execution evidence. See
[settings behavior](docs/SOURCE-NAVIGATION.md).

## Checks

```sh
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm test:sdk
pnpm test:desktop
```

`pnpm check` runs formatting, lint/boundary checks, type checking, unit/integration
tests, and the build. Artifact and desktop checks run after building. Desktop checks
launch a real Electron window with temporary test projects and a real SDK socket;
they do not establish native RN compatibility. Evidence is saved locally under
`.bkb-local/evidence`. Tests using sockets require loopback networking permission.
JDK 17 is required for the Java AST function-length check and its boundary test;
historical Android fixtures select their own build JDK separately.

The SDK artifact check validates ES2015 syntax, production-disabled behavior, packed
installation, and a TypeScript 3.8.3 declaration consumer.

Native checks run explicitly after building/installing isolated fixture dependencies:

```sh
pnpm test:fixture-babel
BKB_ANDROID_SERIAL=<serial> BKB_FIXTURE_NODE=<absolute-node-path> pnpm test:native rn-062
BKB_ANDROID_SERIAL=<serial> BKB_FIXTURE_NODE=<absolute-node-path> pnpm test:native rn-070
BKB_ANDROID_SERIAL=<serial> BKB_FIXTURE_NODE=<absolute-node-path> pnpm test:native expo-058
```

See [fixture setup](fixtures/README.md) for toolchains, APK builds and Expo prebuild.
Results are feature-specific in [the verification manifest](compatibility/verification.json).

## Repository

- `apps/desktop`: Electron main, sandboxed preload, and React renderer.
- `packages/agent`: separate process, project/device discovery, transports, and bounded event store.
- `packages/protocol`: versioned message validation and SDK-safe wire definitions.
- `packages/sdk`: independently packaged, generic custom logging SDK.
- `fixtures`: isolated native compatibility applications with their own installations.
- `compatibility`: published-version inventory and verification policy.

Adapters begin as modules in their owning package. Add another package only when
build, distribution, or compatibility evidence warrants it. Follow
[the engineering standards](docs/ENGINEERING.md) before changing code.

## Planning and evidence

- [Implementation tasks](TODO.md)
- [Execution stages and gates](docs/IMPLEMENTATION.md)
- [Custom logging SDK and console capture](docs/SDK-LOGGING.md)
- [Saved context and presentation preferences](docs/SAVED-CONTEXT.md)
- [Event routing and temporary retention](docs/EVENT-RETENTION.md)
- [SDK pairing and LAN sessions](docs/PAIRING.md)
- [Technical scope](docs/PLAN.md)
- [Expo support](docs/EXPO.md)
- [Visual design](DESIGN.md)
- [Compatibility inventory](compatibility/README.md)
- [Validation evidence](docs/VALIDATION.md)
- [Workspace decision](docs/decisions/0001-workspace.md)

The compatibility target spans every minor from RN 0.62 through 0.88, with exact
published patches recorded in the inventory. These are targets, not verified
support claims. No native version is declared verified solely from desktop tests.

The [Android inspector feasibility probe](docs/ANDROID-INSPECTOR-PROBE.md) now
verifies Paper/Fabric native hit-testing, development JSX locations, and actual
Electron middle-click/remapped input to VS Code. Run `pnpm test:inspector-babel`
and the explicit device/toolchain `pnpm test:inspector` commands from that report.
This is captured-frame fixture evidence; the main inspector panel remains planned.

[Project and Metro connections](docs/CONNECTIONS.md) now include offline endpoint
registration, Reconnect/Forget, independent multi-Metro routing and toolbar filtering.
Development fixture projects are limited to RN 0.70, the latest pinned Expo/current RN,
and RN 0.62. Other version combinations remain unverified; no additional fixtures
are scheduled without a new request.

The views implement the [Graphite](DESIGN.md) theme (light/dark, Geist and Geist Mono,
semantic button variants) through reusable primitives following DRY/KISS; see the
[UX redesign plan](docs/UX-REDESIGN.md) for the remaining workbench phases.
Controls share border-compensated insets; wrapped log rows use measured heights.
Electron checks cover 960/1280/1440 widths, keyboard focus and 200% zoom.

## Images

Optional public-callback integrations cover RN Image/ImageBackground and Expo Image,
with explicit per-runtime capture, bounded history, load outcomes/duration/dimensions,
repeated-load ranking, conditional progress/cache fields, editor navigation and
opt-in captured thumbnails. See [setup, limits and evidence](docs/IMAGES.md).
