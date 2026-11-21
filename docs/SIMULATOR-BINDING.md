# iOS Simulator binding and Native Logs

BKB-022 verifies the iOS Simulator adapter using the existing RN 0.70 fixture.
Android binding retains its separate three-fixture evidence. Physical iOS device
collection remains outside this collector; no additional fixture project was created.

## Ownership proof

Choose the exact Simulator and SDK runtime in the toolbar. Matching device names
include their full device IDs in the selector; Connections lists every device ID.
An ambiguous native bundle lookup fails instead of choosing the first process.

The adapter resolves the installed bundle container and the one running UIKit
application PID. A small macOS helper uses public libproc APIs to read the user-owned
process UID, executable and start time including microseconds. The executable must
match the installed bundle's CFBundleExecutable, with filesystem paths resolved before
comparison. The prior ps timestamp check had only second-level resolution and is no
longer used. The helper validates PID/UID and emits only bounded identity JSON.

The SDK nonce must then appear in the PID-scoped Unified Logging stream. This proves
the selected authenticated SDK connection can emit from that native process. Names,
a port, a selected Simulator or a declared bundle ID alone never establish ownership.
The existing NativeService validates process identity during capture and stopped
binding monitoring, and expires active runtime proofs that stop answering challenges.
A JS reload is distinct from a native process restart and requires fresh verification.

The Swift helper is built into `apps/desktop/dist/darwin-process` by `pnpm build` on
macOS. Compilation treats warnings as errors. Compiler AST source ranges enforce the
80-line function/closure rule. Non-macOS builds skip the helper; Simulator collection
requires macOS, Xcode and the built helper. Release packaging must include this binary
alongside agent.cjs. Signed/distributed app packaging remains a separate release gate.

## Logging coverage

Simulator Native Logs uses `simctl spawn <UDID> log stream --style ndjson --level debug
--process <PID>`. The parser rejects other PIDs and malformed timestamps/types. It
preserves OS timestamps converted to epoch milliseconds and maps Default/Info, Debug,
Error/Fault to the corresponding BKB level. RN's `com.facebook.react.log/javascript`
category is labelled ReactNativeJS as platform JS relay output. Native logs stay out
of Console, and reserved SDK challenge markers never enter the retained event list.

Coverage remains limited to Unified Logging. This does not capture all stdout/stderr,
unredact private OSLog values, or guarantee that every framework message is delivered.
Simulator capabilities remain limited with this reason; they no longer claim that
native fixture verification is absent. Native buffers, line drops and cleanup use the
existing bounded collector lifecycle.

## Verified configuration

The live proof uses RN 0.70.15, Hermes/Paper, the RN fixture's pinned Node 16.20.2,
Xcode 16.4 (16F6), CocoaPods 1.17.0, arm64 and iOS Simulator 18.5 on iPhone 16 Pro.
The selected bundle ID is com.bkbhermes and Metro uses port 8088. Build arguments set
these explicitly rather than silently accepting the template's default bundle ID.

The fixture disables Flipper because binding does not need it. CocoaPods generated
its workspace/lock and integrated the existing iOS project. Other native dependency
versions are unchanged. Pods, generated build files and DerivedData are ignored;
reproducible fixture configuration and Podfile.lock remain available for review.

```sh
orca emulator attach 'iPhone 16 Pro' --json
BKB_IOS_UDID=<selected-UDID> pnpm simulator:build rn-070
BKB_IOS_UDID=<selected-UDID> pnpm test:simulator-binding
```

The build locates the fixture's pinned Node, runs pod install in its iOS directory,
builds with code signing disabled and installs the debug app into the selected booted
Simulator. Logs remain under `.bkb-local/ios/rn-070`. It does not start Metro.
The probe owns its Metro, private pairing setup and temporary JS entry changes.
It restores original App/index/config inputs, stops its owned processes, and shuts
down the Simulator used for its shutdown lifecycle test. Do not use that probe on a
Simulator needed for another active session.

## Acceptance and limits

The probe verifies nonce binding, native PID ownership, parsed log delivery, marker
exclusion, stop/start, JS reload within the same native process, binding expiry,
native restart with a new process identity, re-verification and Simulator shutdown.
Orca's accessibility tree confirms the RN fixture screen is running. Configuration
hashes and agent/helper checksums are recorded with the evidence.

Focused tests cover microsecond birth changes/PID reuse, wrong executable, multiple
matching native processes, invalid UDIDs and Unified Logging timestamp/level/PID
filtering. Existing Android binding and registry tests continue to pass. UI checks
reuse the existing desktop and Native Logs flow rather than adding another framework.

This verifies one Simulator/toolchain/RN combination. Expo/current RN and RN 0.62 iOS
builds, other iOS releases, physical iOS devices and release packaging remain separate
compatibility work. The continuous RN support target is unchanged; unknown combinations
must pass the nonce proof and are not inferred supported from this result. Preview,
hit-testing and source navigation are not delivered by completing this binding ticket.
