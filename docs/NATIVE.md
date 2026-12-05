# Native integration rules

Scope note: all profiling is excluded by the current product plan. Profiling-specific
guidance below is retained for historical reference and creates no active work or
release gate. Current native work covers verified binding, logs, inspection and
optional on-device render overlays. See [DEVELOPMENT-TOOLS.md](DEVELOPMENT-TOOLS.md).

Status: Android native binding/logging and the RN 0.70/iOS 18.5 Simulator path are
verified within their recorded coverage. See [Simulator binding](SIMULATOR-BINDING.md). Android RN 0.62 fixture builds and Java
AST function-length checks are implemented. Apply the [engineering standards](ENGINEERING.md)
and the same 80-line function limit to handwritten Kotlin, Java, Swift, Objective-C,
Objective-C++, and C++ when those languages are introduced.

These are BKB policies informed by the linked platform documentation. They do not
claim that every platform capability exists on RN 0.62 or on every device.

## 1. Use native code for a demonstrated requirement

- Prefer device CLIs or a small helper process when they satisfy the requirement.
  Add an in-app module when data or control genuinely requires application integration.
- Keep custom logging usable without native code. Do not couple its public interface
  to JSI, TurboModules, Fabric, a particular SQLite library, or a native network client.
- Keep platform implementations behind narrow collector contracts: discovery,
  start/stop, capabilities, events, and cleanup. Avoid exposing platform objects on the wire.
- Prefer Kotlin for new Android helpers and Swift for new Apple helpers when the
  supported toolchain allows them. Java/Objective-C shims or separate legacy packages
  are acceptable when required for historical RN integration.
- Add C++/JNI/JSI only when a measured requirement warrants their lifetime and build
  complexity. Do not add them solely to share a small amount of platform code.

## 2. Compatibility and build isolation

Expo-specific setup and acceptance gates are defined in [EXPO.md](EXPO.md).
Expo Go is outside the supported scope. Use app-specific development/native builds
with verified application identity. When a collector needs an in-app module, add it
through a compatible native workflow and rebuild the application binary.

- Record Android API/ABI, JDK, Gradle/AGP, Kotlin, NDK when applicable, Xcode, Swift,
  deployment targets, RN/React versions, and architecture in each native fixture.
- Pin compatible build tools and use explicit minimum OS requirements. Modern helper
  builds and legacy in-app modules may need different toolchains and deployment targets.
- Do not require a legacy RN application to adopt New Architecture or upgrade its
  native toolchain just to emit custom logs.
- Keep legacy bridge and modern TurboModule/Fabric adapters separate where their
  contracts differ. Gate implementation by verified capabilities, not version guesses.
- Isolate private RN integration points in versioned adapters with fixtures. Do not
  treat renderer internals as a stable public API.
- Use documented platform APIs by default. Private system APIs require an explicit
  design decision describing compatibility and distribution consequences.
- Inspect shipped artifacts to ensure optional debug instrumentation is absent or
  inactive as documented. Debug flags alone are not proof of production isolation.

## 3. Threading and lifecycle

- Declare which queue/thread owns mutable state and each platform operation. Do not
  assume all RN versions invoke native methods on the same queue.
- Dispatch UI access and view hit-testing to the appropriate UI thread. Run log
  parsing, serialization, file I/O, and expensive sampling outside UI/JS critical paths.
- Separate module lifetime, collector lifetime, app-process lifetime, and JS-runtime
  lifetime. Reload can destroy a runtime without destroying the application process.
- Provide idempotent start/stop and explicit cleanup. Remove observers, listeners,
  timers, callbacks, sockets, files, and capture sessions when their owner ends.
- Use the lifecycle hooks supported by the selected adapter. Modern RN documents
  module initialization/invalidation hooks, including Android `invalidate` and iOS
  invalidation protocols; historical versions must be checked independently.
  [RN module lifecycle](https://reactnative.dev/docs/the-new-architecture/native-modules-lifecycle).
- Never emit into a destroyed runtime or settle an application-facing callback twice.
  Associate asynchronous results with a runtime generation and reject stale delivery.
- Do not retain JSI runtime/value references beyond their valid owning lifetime or
  access them from an arbitrary collector thread. Introduce an explicit runtime-safe
  scheduling boundary if a JSI implementation is needed.
- Keep synchronous bridge calls off hot paths. They require an explicit justification
  and verification of threading behavior for each supported architecture.
  [Android legacy modules](https://reactnative.dev/docs/legacy/native-modules-android),
  [iOS legacy modules](https://reactnative.dev/docs/legacy/native-modules-ios).

## 4. Android implementation

- Bytecode instrumentation is a debug-only build-time tool. It rewrites a short list of named
  methods (`BkbTargets`), never compiles against the libraries it hooks, calls only public
  `BKBHooks` methods that catch everything, and ships no code to other build types. Its
  build-time failures become one warning, not a failed build.
- Use a collector-owned coroutine scope when coroutines are supported by its toolchain.
  Inject dispatchers for work that must leave the main thread. Cancel owned jobs on stop.
- Do not use GlobalScope for resource-owning collectors or block UI/RN threads with
  `runBlocking`. Propagate cancellation rather than consuming CancellationException.
- Use structured error handling and close resources on all terminal paths. Catch
  expected I/O failures specifically; do not mask collector defects as successful capture.
  [Android coroutine guidance](https://developer.android.com/kotlin/coroutines/coroutines-best-practices).
- Avoid retaining Activities or Views in long-lived collectors. Use application
  context where sufficient and unregister lifecycle observers when no longer needed.
- Target explicit device serials and verified app processes for Logcat, meminfo,
  and profiling. Handle authorization loss, offline devices, app restarts, and PID reuse.
- Parse tool output defensively. Record OS/tool versions, support format changes,
  and retain bounded diagnostic samples when parsing fails.
- Use `dumpsys` service-specific commands for supported diagnostics, preserving PSS,
  RSS, and other reported categories as distinct measurements.
  [Android diagnostics](https://developer.android.com/tools/dumpsys).
- Select permissions and profileable/debuggable requirements per collector. Report
  unsupported operations without silently escalating to root or changing device settings.
- Add JNI reference management, checked error paths, and RAII ownership if JNI is
  introduced. Native pointers must not escape as unvalidated identifiers.

## 5. Apple implementation

- Use explicit queues or actor isolation for shared mutable state. Keep UI operations
  on the main thread and expensive capture/serialization off it.
- Use Swift structured concurrency, actor isolation, and checked Sendable contracts
  for helpers whose Swift/compiler and deployment targets support them. Legacy modules
  may use compatible queues/callbacks instead; they still need explicit ownership.
- Do not silence concurrency problems with `@unchecked Sendable` or unsafe isolation
  escapes without a documented synchronization invariant and targeted verification.
  [Swift concurrency](https://docs.swift.org/latest/documentation/the-swift-programming-language/concurrency/),
  [Sendable](https://docs.swift.org/latest/documentation/swift/sendable/).
- Review closure captures and delegate/observer ownership for retain cycles. Use
  weak captures where lifecycle requires them; do not drop required work accidentally.
- Close file descriptors, invalidate timers, remove observers, and cancel tasks
  explicitly at collector stop; do not depend only on deinitialization.
- Distinguish Simulator, paired physical devices, and their available tooling.
  An OSLog stream is not a guarantee of complete stdout/stderr coverage.
- Scope native tooling to a verified device/app process. Preserve UDID/CoreDevice
  identifier mapping without assuming identifiers from different tools are identical.
- Preview capture uses the permissions and APIs of the supported macOS release.
  Verify consent, dimensions, scale, orientation, frame ownership, and coordinate
  transforms. Simulator window capture is not equivalent to physical-device mirroring.
  [ScreenCaptureKit](https://developer.apple.com/documentation/screencapturekit).
- Validate available `xctrace` templates/schema against the installed toolchain;
  unsupported capture must remain unavailable rather than returning fabricated values.

## 6. Device commands and helper processes

- Spawn a configured executable with an argument array and `shell: false`. Never
  interpolate device names, bundle identifiers, file paths, or payloads into shell code.
- Apply command timeouts, output limits, cancellation, exit-status checks, and
  lifecycle-owned process cleanup. A closed UI panel must not orphan a capture process.
- Keep stdout, stderr, and protocol data distinguishable. Version helper handshakes
  and validate their messages just like an external SDK connection.
- Keep pairing tokens out of committed configuration and ordinary diagnostics.
  Redact sensitive arguments or use safer credential transport when available.
- Device discovery is not proof of app binding. Revalidate device/app/process/runtime
  before sensitive target-specific commands and after reconnect or process restart.
- Device-wide commands and energy traces acquire shared-device resource locks across
  all projects. UI selection changes do not transfer lock or recording ownership.
- Do not reset global battery history, kill unrelated processes, or change device
  configuration merely to make capture easier.

## 7. Capture fidelity and backpressure

- Bound native buffers by bytes and event count. Batch across JS/native and helper
  boundaries; sampling and queue overload must expose drop counts and coverage gaps.
- Preserve device timestamps, units, and clock domains. Detect clock discontinuities
  rather than forcing data from different clocks into a misleading order.
- Logging and profiling must not recursively capture their own transport traffic,
  trigger infinite console loops, or keep remote objects alive indefinitely.
- HTTP interception preserves request bodies, response stream ownership, cancellation,
  ordering, and callback behavior. Reading a body for capture must not consume it
  before the application can read it.
- Capture bounded previews of streaming/binary data. Redact secrets before transport
  and persistence. Do not log tokens or full database content by default.
- Prefer integration with app-owned HTTP clients. Global swizzling/hooking requires
  an explicit decision with coexistence, reversibility, and version-specific tests.
- Report exact network coverage. OkHttp/URLSession capture does not establish support
  for arbitrary native HTTP libraries or WebSocket traffic.
- Element bounds and source ownership require architecture-specific verification.
  Preserve orientation/scale and distinguish host views from composite components.

## 8. Profiling integrity (archived; excluded from current scope)

- Record device model/OS, build mode, engine, app process, collector configuration,
  sampling intervals, and enabled instrumentation in each recording.
- Separate JS heap, native footprint, RSS/PSS, CPU sampling, and React render time.
  Missing/unsupported data is not zero. Retain measurement provenance and units.
- Energy measurements require physical hardware. Android rail availability is
  device-specific and rail totals must not be presented as exact per-app usage.
  [Android Power Profiler](https://developer.android.com/studio/profile/power-profiler).
- Observe Apple Power Profiler's OS/device and charging constraints. Keep system
  energy and app power-impact tracks distinct; compare suitable recordings on the
  same device model rather than treating all power-impact values as interchangeable.
  [Apple Power Profiler](https://developer.apple.com/documentation/xcode/measuring-your-app-s-power-use-with-power-profiler).
- Preserve raw trace artifacts and metadata. Never infer a precise per-app energy
  value from battery-percentage change alone.
- Measure collector overhead on repeatable workloads before publishing performance
  claims. Keep heavy capture opt-in and stop it when the owning session ends.

## 9. Native acceptance checks

- Introduce platform-appropriate format/lint/compiler checks with the first native
  implementation. Kotlin/Java and Swift/Objective-C may require different tools.
- Enforce the 80-line policy using syntax-aware checks that count physical lines,
  including comments/blank lines. Validate native tool behavior rather than assuming
  its default function-length metric matches BKB policy.
- Build and execute relevant legacy/modern fixtures. Verify native package installation
  without modifying unrelated host-app dependency versions.
- Android capture logic that needs no Android class (image probe, body tap, event queue,
  interceptor) has JVM unit tests in `packages/sdk/android-tests`, run against real OkHttp and
  MockWebServer: `cd packages/sdk/android-tests && ./gradlew test` (OkHttp 3.12.12, the version
  of React Native 0.62 to 0.70), and with `-PokhttpVersion=4.9.2` or `5.1.0` for the others.
  The project compiles the library's debug sources except the four classes that use React
  Native (`BKBNetworkModule`, `BKBNetworkCapture`, `BKBClientInstaller`, `BKBBridgeJson`), which
  the fixtures' debug assembly compiles; a stand-in `BKBNetworkModule` (in `src/stubs`) gives
  `BKBHooks` its sink. It also compiles the Gradle plugin source
  (`android/bkb-network-gradle-plugin`) and tests it on the JVM: the ASM transform runs over
  the real `okhttp3.OkHttpClient` class and over generated builder classes (the hook call is
  first, once, only in the named methods, and a client built with `new OkHttpClient()` gets the
  interceptor exactly once), plus the dependency scan, the detection file and `BKBCoverage`.
  The plugin's registration with AGP is proven by the fixtures' builds, not by this project.
  It is not part of the npm package.
- The image library adapters (`BKBFrescoAdapter`, `BKBGlideAdapter`, `BKBCoilAdapter`,
  `BKBPicassoAdapter`) are tested in the same project with look-alike library classes that carry
  the real package and method names (`src/test/java/com/...`, `coil`, `coil3`), because the real
  builders need an Android `Context`. They assert idempotent install, merging, the `image-load`
  JSON, the rate cap and its drop count, bounded in-flight state, status values and that
  hostile arguments never throw. Real library versions are checked on a device (see
  [NETWORK.md](NETWORK.md), image library adapters), not by these tests.
- The Gradle plugin and its delivery (docs/NETWORK.md, "Image libraries and the Gradle plugin"):
  the jar in the package is built from the plugin source by `pnpm build` and checked by
  `pnpm test:sdk`; `pnpm test:release-noop` proves release and `debugOptimized` carry none of it
  (stub classes only, no inserted-call strings, no detection asset, an untouched OkHttp
  constructor) while debug has the hook call and the asset.
- Image capture end to end on a device, without Electron: install the fixture's debug build
  with the current packed SDK, then
  `BKB_ANDROID_SERIAL=<serial> node scripts/network-images-probe.mjs <rn-070|expo-058>` starts a
  headless agent, the fixture's Metro and an image server, collects the `bkb.network` events and
  `node scripts/network-images-report.mjs <events.json>` runs the protocol's `networkRows` over
  them (rows with their facts, `row.load`, `unmatchedLoads`, coverage). It needs the debug
  APK's own image cache cleared between runs (the probe clears the app data), because a cache
  hit makes no request. Results are in `compatibility/network-images-verification.json`.
- Exercise start/stop/reload/reconnect, cancellation, PID reuse, lost permissions,
  backgrounding, queue saturation, and simultaneous projects sharing a device.
- Compare captured logs/network/metrics with independent ground truth. Test that
  instrumentation preserves return values, errors, body streams, and app lifecycle.
- Use sanitizers, native memory tools, and race diagnostics when relevant and supported
  by the fixture toolchain. Disabled diagnostic tooling is not evidence of safety.
- Treat simulators, emulators, physical devices, architectures, and toolchains as
  separate verification dimensions. Publish gaps and conditional capabilities.
- Verify production artifacts contain no active debug sockets, capture hooks, or
  collectors when instrumentation is disabled.
