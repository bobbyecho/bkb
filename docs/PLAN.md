# Standalone Electron debugger for React Native

Status: active product plan, revised on 2026-11-19 at the owner's request.
All profiling is excluded from current delivery. Assets, Storage and
Re-renders replace that roadmap. Their detailed contracts and acceptance gates are
in [DEVELOPMENT-TOOLS.md](DEVELOPMENT-TOOLS.md).

Implementation order: [IMPLEMENTATION.md](IMPLEMENTATION.md). Delivery status:
[TODO.md](../TODO.md). Existing runtime evidence: [VALIDATION.md](VALIDATION.md).
S7/S8 baseline records remain distinct from the subsequent desktop alignment delivery.
Asset Explorer, retained Bundle Analysis, Console,
Native Logs and scoped Refresh have the evidence recorded by their completed tickets.
The selected RN 0.70/iOS 18.5 Simulator binding path is verified with limited Unified
Logging coverage. BKB-017 now verifies physical Android binding/logs on OPPO
CPH2239/Android 11 with RN 0.70; see [the recorded scope](PHYSICAL-ANDROID-NATIVE.md).
Physical iOS and other untested iOS combinations retain their documented limits.
[S2 reconciliation](S2-RECONCILIATION.md) closes BKB-014/016 against existing S5 records.
S11, including BKB-053, is not started and awaits explicit owner instruction.
Periodic [device Preview](PREVIEW.md) is now implemented for Android and Apple
Simulator with scoped process verification and cancellation. Emulator and RN 0.70
Simulator execution are verified; physical Android still needs phone evidence, and
optional element selection, hierarchy, props and source metadata are implemented.
Preview-to-editor mouse, keyboard and action routes are implemented with project/global
editor preferences. BKB-038 orientation acceptance passes Android landscape and both
iOS Simulator landscape directions using the optional debug-only orientation pod.
BKB-039 verifies nested/wrapped views, list scrolling, explicit modal roots, shared
source and disconnect/unavailable recovery in the three approved fixtures, with
[renderer-specific limits](INSPECTOR-ACCEPTANCE.md). BKB-040 adds the optional
[fetch/XHR lifecycle collector](NETWORK.md), verified in the three Android fixtures.
BKB-041–043 add bounded headers/materialized text previews, elapsed timing, the
Network list/detail workbench and an optional verified Android OkHttp metadata path.
Per-API coverage keeps native iOS and unverified Expo APIs explicit; stream bodies
are never read for previews. See [Network](NETWORK.md) for the recorded limits.
Native image requests on Android (RN `<Image>`, expo-image, Fresco, Glide, Coil, Picasso)
appear as Network rows with an Image filter and image facts: see
[Image requests in Network](NETWORK-IMAGES.md), built through BKB-224 to BKB-232.
See [Console and Native Logs](CONSOLE-NATIVE.md). The version-1
[identity/capability registry](IDENTITY-REGISTRY.md) now supplies canonical Connections
coverage; the selected Simulator binding path is verified; broader connection lifecycle
work and other iOS combinations remain open.
See [Assets baseline](ASSETS.md). The Images tab was retired by [decision 0011](decisions/0011-network-images-replace-images-tab.md).
Read-only Storage delivery and its exact limits are in [STORAGE.md](STORAGE.md).
The optional [Re-renders observer](RENDERS.md) now proves BKB-079/080 on the three
approved Android fixtures. Its tracking/count/diff backend does not enable profiling.
BKB-081 adds opt-in on-device outline/flash highlights; BKB-082 adds the desktop
workbench. BKB-083 closes native acceptance for the three approved Android fixture scenarios;
see [coverage and limits](RENDERS-ACCEPTANCE.md). S11 hardening remains open.

## 1. Final active feature inventory

| Feature                       | Delivery scope                                                                                                                                                                                                      |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Standalone desktop            | Electron application; no VS Code/Cursor/Windsurf host extension required                                                                                                                                            |
| Connections                   | Multi-project, independent multi-Metro endpoints, device/app/runtime selection, explicit identity and pairing, reconnect and disconnected states                                                                    |
| Native Logs                   | Separate native application log tool with Android Logcat and iOS Unified Logging labels; verified app/process ownership and restart handling                                                                        |
| Console                       | JavaScript runtime, Metro/Expo bundler output and generic custom SDK events; source/channel/level filters, structured payloads, table/span details, pause, Clear and permitted copy; evolves the existing Logs view |
| Generic custom SDK logs       | Manual log/channel/table/span APIs; user-supplied events for any library; no predefined Redux/AsyncStorage logging adapters (SQLite: see the SQLite plugin row)                                                     |
| Preview and element inspector | Android/iOS Simulator preview, Paper/Fabric selection, hierarchy/props, source metadata and source navigation where available; Hermes apps only (decision 0010)                                                     |
| Editor and input preferences  | Middle/scroll-wheel click by default; remappable gesture and keyboard alternative; visible action; VS Code/Cursor/Windsurf/custom editor settings                                                                   |
| Network inspector             | Requests, responses, headers, payloads, status, duration, size and errors; bounded/redacted data and actual HTTP-stack coverage                                                                                     |
| Assets                        | Primary visual Asset Explorer with inventory, safe previews, kinds, known sizes/variants and duplicates; separate Bundle Analysis menu retains S7 module/package attribution and comparable artifact deltas         |
| Image requests                | Shown in Network with an Image filter and image facts (decision 0011, [plan](NETWORK-IMAGES-PLAN.md)); the former Images tab is retired                                                                             |
| Storage / keys and values     | Read-only provider/namespace/key/value inspection; AsyncStorage first and a project-defined provider contract; search, refresh and bounded text/JSON details                                                        |
| SQLite plugin                 | `@bkbdev/plugin-sqlite` (decision 0012, [plan](SQLITE-PLAN.md)): Tables and a query log through expo-sqlite, op-sqlite and react-native-sqlite-storage adapters; database file fallback for other libraries         |
| Re-renders                    | On-device highlight boxes, observed render reasons, before/after prop/state values, component-instance counts sorted descending and source navigation                                                               |
| Sessions and data controls    | Temporary target-scoped in-memory history, bounded retention, search, Clear, redaction and visible data loss/incomplete states                                                                                      |
| Application preferences       | Graphite Light/Dark with System mode; Geist Sans/Geist Mono; minimum 14px text, keyboard/focus and saved preferences                                                                                                |

The desktop workflow and acceptance criteria are owned by [DESKTOP-DX.md](DESKTOP-DX.md).
Buoy is the DX/workflow reference; Graphite styling per decision 0004. Header branding is BKB
alone. Wide windows use shared list/detail panes; narrow layouts restore list position
and focus through an explicit Back action. No future tool appears as a fake working panel.

Re-render tracking counts committed re-renders, with initial mounts separate.
Rapid visual events may refresh the same outline while preserving counts. Parent
attribution exposes confidence and unknown cases; missing state values remain
unavailable. These semantics are part of the feature contract, not a promise of
universal private React API access. See the detailed tool plan.

Storage's first delivery performs no edits, deletes or clears. Its AsyncStorage
inspection provider is independent of the deferred predefined custom-log adapter.
Bundle bytes are artifact analysis, not memory measurements.

Diagnostic history lasts only for the running BKB session, with bounded retention
and a Clear action. User-facing export of logs, diagnostic history, network data,
render events and snapshots is excluded. Cross-restart history persistence is deferred.
Workspace/editor preferences and imported build artifacts have separate ownership.

## 2. Explicit exclusions

All profiling is deferred: React render-duration/commit profiling, flamegraphs,
JS/native CPU sampling, heap snapshots, allocation/leak analysis, native process
memory metrics, battery/energy collection, Instruments/Perfetto profiler integration,
and profiler trace import/export. Re-render change/count inspection remains active.
No profiler panel or profiling verification is a prerequisite for this delivery.

The [archived profiling proposal](archive/PROFILING-PLAN.md) and recorded probe
artifacts preserve history only. Existing probe code has not been removed by this
planning revision; BKB-061 retires automatic profiling from default acceptance runs.
Generic SDK spans remain user-authored custom log events.

Adopting Buoy does not add AI/MCP, account/cloud services, production capture,
image failure simulations, cache mutation or image re-encoding to this delivery.

Other deferred work: predefined library logging adapters, storage mutation and
predefined MMKV/secure-storage providers, request mocking/TLS proxies,
APK/IPA/native-library size analysis, cloud build orchestration, a built-in code
editor, Windows/Linux desktop packages, and full physical-iOS preview mirroring.
Expo Go has no implementation or partial-support path.

## 3. Architecture and repository strategy

Keep the four-package monorepo: Electron desktop, local agent, protocol and JS SDK.
Create additional optional integration modules/packages only when working code needs
them. Apply [ENGINEERING.md](ENGINEERING.md), [TYPESCRIPT.md](TYPESCRIPT.md),
[NATIVE.md](NATIVE.md), and [DESIGN.md](../DESIGN.md): English project content,
human readability, lean modules, first-class functions, descriptive names, and at
most 80 formatted lines per handwritten function. Apply DRY/KISS and shared reusable
UI primitives with one token/spacing owner as specified in DESIGN.md.

- Electron renderer owns presentation and selection state, with no Node privileges.
- Main/preload expose validated named capabilities and safe external-editor launching.
- The separate agent owns connections, command routing, native tools, bounded data
  capture and artifacts. One owned runtime connection multiplexes tool consumers
  where the engine allows only one debugger.
- The protocol defines versioned event, command, identity and capability schemas.
- The logging SDK remains JS-only and independent of third-party
  storage/image libraries. Its optional native-binding challenge uses a guarded,
  capability-isolated RN host logging hook without replacing it. Optional development integrations provide tool events and
  a narrow authenticated command bridge where required.
- Asset Explorer uses explicit workspace/Metro inventory sources; optional observation
  comes from a selected runtime. Bundle Analysis retains immutable workspace/artifact
  scope. Storage and Re-renders are runtime operations. Native log/overlay
  access additionally needs verified device and application-process identity.

Compose with Community CLI/Expo Metro and Babel configurations. Development source
metadata must not replace the project's normal presets. Use native helpers only
when a demonstrated requirement cannot be met through supported JS/runtime APIs.
Do not move JS execution into another engine to obtain feature coverage.

## 4. Identity, multi-project and device behavior

Keep logical project identity separate from local workspace/root identity. Each
workspace can register several Metro endpoints. SDK pairing tokens bind an incoming
connection to a workspace independently of current UI selection. Ports, app names,
device names and framework versions alone do not prove target ownership.

Maintain explicit workspace, Metro instance/connection generation, device, app,
process start/instance, target, runtime, request and capture/baseline identities as
needed. Replace runtime identities after reload and reject stale command responses.
Metro and SDK targets stay separate until a verified binding links them.

The toolbar offers Project, Metro, Device and App / runtime selection. All-device
or all-Metro views aggregate logs only. Storage reads, render tracking
and element selection target one runtime. Asset Explorer labels graph inventory and
runtime observation separately. An analysis artifact retains its workspace
and build identity without a device selection. Switching views never reassigns
background events, source maps, artifact ownership or commands.

Android uses an explicit ADB serial; iOS Simulator uses an explicit UDID. Native
commands require app/process evidence, including process start identity to handle
PID reuse. Ambiguous targets remain unbound. RN 0.62/JSC now has a verified opt-in SDK console fallback. Other tools still need
independent development-bridge evidence when their debugger capability is absent.

Current [connection implementation](CONNECTIONS.md) supports saved loopback endpoints,
explicit Reconnect/Forget, independent sockets and Metro filtering. Typed registries, scoped verified Android/Simulator binding and temporary
[LAN SDK pairing](PAIRING.md) are implemented. [Saved view context and scoped log filters](SAVED-CONTEXT.md) are also implemented;
the [automated multi-device routing matrix](ROUTING-VERIFICATION.md) is verified.
Physical-device networking and broader RN/OS coverage remain separate compatibility work.

## 5. Existing debugger tools

The planned developer-facing names are **Console** for JavaScript runtime, Metro/Expo
bundler output and custom SDK logs, and **Native Logs** for native application output.
Console evolves the existing Logs destination; do not create a separate Metro tool or
an overlapping JS log view. Source labels/filters distinguish Runtime, Metro and SDK.
Metro build/reload/warning/error entries retain server-level ownership rather than
being attributed to the currently selected JS runtime. Platform labels inside Native
Logs are Logcat (Android) and Unified Logging (iOS).
Runtime capture or an SDK fallback handles RN generations that do not
forward console output through Metro. Native collectors must follow the verified
app process through restarts without capturing another app's logs.

The element inspector resolves actual native coordinates to a component hierarchy
and source metadata. Android and iOS Simulator preview routes require correct
scale, inset, orientation and frame ownership. Middle click opens the configured
external editor; a remapped gesture, keyboard shortcut and visible action provide
equivalent navigation. Validate canonical source roots and pass editor arguments
without a shell. See [SOURCE-NAVIGATION.md](SOURCE-NAVIGATION.md) and the existing
[Android feasibility report](ANDROID-INSPECTOR-PROBE.md).

Network inspection starts with bounded JS/runtime capture and adds native HTTP-stack
coverage only where verified. Preserve original application bodies/callbacks, avoid
duplicate fetch/XHR records, and mark incomplete, redacted and unsupported fields.
Image loads can occur outside fetch/XHR; native image traffic is captured as Network rows
(decision 0011, [NETWORK-IMAGES-PLAN.md](NETWORK-IMAGES-PLAN.md), user guide
[NETWORK-IMAGES.md](NETWORK-IMAGES.md)). Android only so far; iOS native capture is not started.

The custom SDK keeps its actual [public API](../packages/sdk/README.md): createLogger,
log, channel, table, startSpan, connection state and disconnect. Calls carry event
payloads; authenticated connection state supplies workspace/runtime identity. Keep
bounded serialization/queues, one-time span settlement, reconnect/deduplication and
verified production-disabled behavior. No new predefined library logging adapters
are introduced by the Storage inspector.

### Development refresh

The implemented Refresh action has remappable Cmd+R (macOS) / Ctrl+R (Windows/Linux)
shortcut in Preferences. The action requests app reload through the explicitly
selected Metro, or a verified per-runtime reload capability when available. It must
not reload BKB's Electron renderer, silently choose another workspace/Metro, restart
an externally owned server, or clear caches. Explain when Metro broadcasts reload to
all its connected apps instead of targeting one device. Show pending/error/unavailable
states and reject stale acknowledgements after a context change. See [DESKTOP-DX.md](DESKTOP-DX.md).

## 6. Compatibility and fixture policy

Target the continuous RN minor range from 0.62 through the current pinned stable
0.8x release, with extensible adapters for later releases. Version intent is not
blanket verification. Detect actual React/RN, engine, architecture, build mode,
platform and tool capabilities. Preserve legacy SDK JS/declaration compatibility.

Development fixture projects are limited to:

1. RN 0.70.15 / Hermes / Paper.
2. Latest pinned Expo development build: Expo 58.0.26 / RN 0.88.1 / Fabric.
3. RN 0.62.3 / JSC / Paper for the lower bound.

Add scenarios to these projects, not more RN/Expo fixture projects. Other versions
and historical Expo workflows remain unverified until evidence exists. Expo uses
app-specific development/native builds, prebuild/CNG or bare modules; Expo Go is
excluded. See [EXPO.md](EXPO.md), [fixture setup](../fixtures/README.md), and
[the compatibility inventory](../compatibility/inventory.json).

## 7. Delivery and release gates

The scoped desktop alignment pass, S3-S10 implementations and their recorded feature
acceptance are delivered. BKB-014/016 are reconciled to existing S5 evidence;
BKB-017 has physical Android binding/log execution evidence for the recorded phone. Wider platform and
version compatibility is distinct from completion of those implementation tickets.
See [current reconciliation](S2-RECONCILIATION.md) and
[IMPLEMENTATION.md](IMPLEMENTATION.md).

S11 release gates remain planned and unchecked. Do not begin BKB-053 or any other
S11 work until the owner explicitly instructs it. The requirements below describe
that held stage, not authorization to execute it now.

Every active feature needs source/protocol validation, bounded resources, cleanup,
reload/context isolation, offline/error states and disabled-production checks.
Use controlled actions in the three approved fixtures and independent expected
values/counts. Enforce both themes, local fonts, 14px minimums, keyboard/focus and
narrow/enlarged-text layouts. Verify load/long-session behavior and publish only
capability claims supported by evidence. No profiling test blocks active release.

## 8. Decision and technical references

The latest product decision is [0003-desktop-dx-alignment.md](decisions/0003-desktop-dx-alignment.md).
The earlier scope decision and historical task mapping are in
[0002-development-tools.md](decisions/0002-development-tools.md).
Primary references for the new integrations are listed beside their constraints in
[DEVELOPMENT-TOOLS.md](DEVELOPMENT-TOOLS.md). Existing native captures and profiler
observations remain unchanged historical evidence, not an active feature backlog.
