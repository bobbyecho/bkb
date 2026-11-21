# S2 native integration findings

Current disposition, 2026-11-21: [S2 reconciliation](S2-RECONCILIATION.md) closes
BKB-014/016 against later BKB-036 through BKB-039 records. The subsequent authorized
BKB-017 [physical Android check](PHYSICAL-ANDROID-NATIVE.md) now supplies scoped
binding/log proof on OPPO CPH2239/Android 11 with RN 0.70. The observations and hashes below are
the historical 2026-11-18 checkpoint, not the current implementation backlog. S11
and BKB-053 await the owner's explicit instruction.

Scope revision: all profiling is excluded from current delivery. React/CPU/heap,
native-memory and energy observations below are historical evidence, not active
features or acceptance gates. The replacement tools are specified in
[DEVELOPMENT-TOOLS.md](DEVELOPMENT-TOOLS.md). Assets has separate [artifact/UI evidence](ASSETS.md);
Images, Storage and Re-renders have no runtime evidence yet.

BKB-061 is implemented: current fixtures and version-2 native probes omit profiling.
The native results below predate that cleanup and retain their original source
hashes. Revised fixture sources have Babel/contract checks, not a new native run.

Recorded on 2026-11-18, when S2 was still in progress. The findings below establish
specific Android development workflows; they do not establish the full release matrix.
[Machine-readable observations](../compatibility/verification.json) record source,
lockfile, installed SDK and APK checksums, backend versions, and local evidence paths.

## Verified development fixtures

| Fixture                                 | Engine / architecture | SDK and reload                       | Runtime console                                        | React commits         | Heap / CPU                                   |
| --------------------------------------- | --------------------- | ------------------------------------ | ------------------------------------------------------ | --------------------- | -------------------------------------------- |
| RN 0.62.3 / React 16.11.0               | JSC / Paper           | Passed                               | No debugger target observed; JS console reached logcat | Opt-in subtree passed | Not verified through debugger                |
| RN 0.70.15 / React 18.1.0               | Hermes / Paper        | Passed                               | Passed                                                 | Opt-in subtree passed | Heap usage observed; CPU command unavailable |
| Expo 58.0.26 / RN 0.88.1 / React 19.3.0 | Hermes / Fabric       | Passed in its own development client | Passed                                                 | Opt-in subtree passed | Heap usage and CPU call tree observed        |

All three ran on the same Android 16/API 36 arm64 emulator with 4 KiB pages.
Each fixture installs the packed SDK independently. Log, channel, table, and span
operations, one-time span settlement, native button input, and a new runtime ID
under the same workspace after reload are checked. The tests also capture a
PID-scoped native log dump, one native PSS sample, and a screenshot.

The Expo workflow retains its normal entry point, Metro defaults, default Babel
preset and generated Android project. The inspector follow-up composes an optional
development metadata plugin with that preset. Repeated prebuild checks application/
native configuration and inspector Babel/source inputs through `pnpm test:expo-prebuild`. This does not prove arbitrary config
plugins, Router projects, repeated clean prebuild, or historical Expo workflows.
The launcher is opened with the fixture's application ID and development URL;
onboarding/automatic dev-menu presentation is disabled only for this test launch.
Expo Go is excluded.

## Integration decisions from observed failures

- Metro 0.58's Symbol fallback calls `path.stop()`, ending traversal before later
  Flow/class transforms finish. The JSC fixture disables that fallback with the
  preset's `unstable_disableES6Transforms` option. In this pinned preset the option
  gates the Symbol fallback; it does not disable the other transforms. Native
  `Symbol` and `Symbol.iterator` support are checked in the mounted event. The
  real Metro-transform regression is checked by `pnpm test:fixture-babel`.
- Metro can advertise `[::1]` or `localhost` while the user registered IPv4 loopback.
  Normalize those aliases within the registered port. Reject different ports,
  arbitrary remote hosts, and credential-bearing debugger URLs.
- Historical Hermes discovery can expose a real page and a reloadable `page=-1`
  alias for the same device. Use the reloadable alias instead of attaching two
  clients to one engine. The legacy proxy stores one debugger connection, so
  duplicate attachment can disrupt console delivery and reload.
- Current Expo requires a matching Origin on debugger upgrades. Supply the registered
  Metro origin. Its reload uses an acknowledged version-2 `/message` broadcast;
  an HTTP 200 from `/reload` alone does not establish an application reload.
- Probe commands directly. An unavailable `Profiler.enable` does not prove
  `Profiler.start` is unavailable. Record actual failures and validate a nonempty
  call tree before reporting CPU capture. Inspect evaluation exceptions rather
  than labeling a successful protocol reply as successful JavaScript execution.
- Keep heap usage in bytes, native PSS in KiB, and React duration in milliseconds.
  These measure different things. Samples do not establish leak detection or
  memory-profiler completeness.

The Metro adapter changes are used by the desktop agent. A real WebSocket
integration test covers the Origin header, single reloadable attachment, console
routing, and disconnect behavior. Probe scripts do not add inspector/profiler panels.

## Build and reproduction

See [fixture instructions](../fixtures/README.md). Build BKB and pack the SDK before
installing fixture dependencies. Use each fixture's independent lockfile and Node
version. APK builds used JDK 11 for the legacy fixtures and JDK 17 for Expo.

| Fixture | Native build baseline                                                                                               |
| ------- | ------------------------------------------------------------------------------------------------------------------- |
| RN 0.62 | Gradle 6.0.1 / AGP 3.5.2 / SDK 28 / JSC; unavailable Flipper dependencies removed; isolated SDK view without NDK    |
| RN 0.70 | Gradle 7.5.1 / AGP 7.2.1 / SDK 31 / default Hermes; prebuilt libraries packaged without stripping where unavailable |
| Expo 58 | Gradle 9.4.1 / SDK 37 compilation / default Hermes and Fabric; SDK build tools/platform installed by Gradle         |

Local raw results stay under `.bkb-local/evidence/<fixture>/<run>/`. Regenerate the
tracked summary from a successful result with `node scripts/record-probe.mjs <result.json>`.
A failed run is retained as a failure and cannot be promoted by that command.

## Unresolved acceptance gates and next work

| Gate               | Current boundary                                              | Required next evidence                                                          |
| ------------------ | ------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Historical Expo    | Not built/run                                                 | Pinned SDK 38 independent native workflow                                       |
| Element selection  | Paper/Fabric fixture hit-testing and JSX metadata verified    | RN 0.62/JSC transport, general component cases, matching frontend/backend       |
| Editor navigation  | Real Electron middle-click/remapped input to VS Code verified | Production IPC/panel, project overrides, other installed editors                |
| Android preview    | Captured-frame portrait preview with native hit-testing       | Continuous capture, rotation, changing layout and frame ownership               |
| iOS                | No app fixture, capture, log or memory probe completed        | Simulator application execution and target-scoped native evidence               |
| Native binding     | Process checked within an owned fixture launch                | Production pairing, disconnect/restart/PID-reuse and ambiguous-target tests     |
| React profiling    | Public Profiler callback on an opted-in subtree               | Full-app version-matched React DevTools recording                               |
| Heap profiling     | Usage counters only                                           | Heap snapshots, retention/handle ownership and interpretation                   |
| Energy             | No physical-device trace captured                             | Physical Android and Apple traces, provenance and independent viewer validation |
| Full compatibility | Three configurations                                          | Remaining RN minors, Expo SDKs, platform/engine/workflow combinations           |

Installed Apple Instruments templates were inventoried locally. Their availability
alone proves no per-app energy measurement. No emulator-derived energy value is
reported. Hardware/tooling gaps remain explicit; no calendar estimate for inspector
or energy delivery is justified until these gates are resolved.

## Android inspector follow-up

The [Android inspector report](ANDROID-INSPECTOR-PROBE.md) records the Paper/Fabric
selection and real preview-to-editor proof, development source metadata, command
ownership, rejection guards, and repeatable commands. This closes the captured-frame
Android feasibility task BKB-015. At this checkpoint BKB-014 still explored matching
React DevTools frontend/backend integration and legacy coverage, while the main
inspector panel and preview awaited S5. The implemented SDK/native renderer path and
later BKB-036 through BKB-039 records now supersede that forward-looking status;
see [current scope and closure](S2-RECONCILIATION.md).

## Three-fixture checkpoint and S3 handoff

The owner confirmed development fixture scope on 2026-11-18: RN 0.70, the latest
pinned Expo/current RN, and RN 0.62 only. The lower-bound RN 0.62 rerun passed SDK
logs/tables/spans, React callback commits, reload identity and native captures after
a cold app start. The harness now explicitly stops its own fixture before launch
to avoid reusing an already initialized runtime with older pairing credentials.

No historical Expo or additional RN fixture projects are scheduled. The full range
remains a support target. At this checkpoint, untested combinations and RN 0.62
remote inspection remained unverified. Later SDK/native inspector and Simulator
evidence is tracked separately in the reconciliation; it does not establish legacy
CDP support or universal platform coverage. Historical iOS/inspection constraints
above were carried into their implementation stages
rather than blocking independent S3 work. Energy/profiling work is excluded by the
new scope; it creates no implementation or release gate. Saved multi-Metro registration and
selection are described in [connection behavior](CONNECTIONS.md).
