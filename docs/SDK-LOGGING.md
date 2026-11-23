# Generic SDK logging and console capture

BKB-027 through BKB-030 finalize the generic development SDK and its current
transport/console paths. The canonical public API, usage examples and limits are in
[the SDK README](../packages/sdk/README.md); types are exported from `@bkb/core`.
No predefined Redux/SQLite/AsyncStorage custom-log adapter is provided.

## Ownership and lifecycle

Pairing configuration identifies a workspace independently of toolbar selection.
A named channel describes application-authored events; it does not prove a database,
Metro or native-device association. SDK events remain in Console under Custom SDK.
Native Logs remains a separate verified-process collector.

Initialization is idempotent for the configured identity. Tags/app/connection
metadata are snapshotted, old disconnect handles cannot remove a replacement, and
retained channels stop inspecting payloads after disconnect. Spans settle once.
Transport capture is bounded by count and UTF-8 byte budgets, with one in-flight
batch, ACK/connection deadlines, retry backoff, stale-socket guards and visible
client drop counts. Agent-side retention/drop counts remain separate.

Generic event batches are limited in bytes. Existing tool-specific diagnostic
frames retain their character limits within a bounded byte budget, preserving
multi-value Unicode Storage replies. This distinction has a real-socket regression
test and avoids changing the read-only Storage contract while hardening log queues.

## Console paths

CDP captures `Runtime.consoleAPICalled`, preserves debug/warn/error severity and
false/zero/null arguments, and handles `Runtime.exceptionThrown` as an error event.
Payloads still pass through agent ownership, redaction and retention boundaries.
No JS is evaluated merely to format a console message.

`installConsoleCapture` is an explicit development-only SDK fallback for runtimes
without a usable CDP console path. It captures log/info/debug/warn/error into the
`console-fallback` channel. Importing the SDK never patches console automatically.
One runtime has one capture owner; repeated installation reuses its handle. Original
console behavior is preserved, recursive capture is suppressed, and disposal/logger
shutdown releases owned methods while preserving third-party replacements.

Choose one console collection path for a runtime. Separate unbound CDP and SDK
connections are not deduplicated by message contents, timestamps or app names;
those fields cannot prove they represent the same process. Metro build-output
collection is independent and does not collect forwarded client JS logs.

## Production and compatibility evidence

`enabled: false` is inert. React Native's `__DEV__ === false` forces root SDK,
console capture, Assets, Images and Storage initialization off even if enabled was
true. Packed-CJS VM tests use throwing configuration/payload/provider/WebSocket/
console accessors to check those guards. ESM/CJS output parses as ES2015, and an
installed tarball consumer compiles with TypeScript 3.8.3.

The final archive is installed into only the three approved native fixtures:

| Fixture                                    | SDK/native development contract | Console evidence                                          |
| ------------------------------------------ | ------------------------------- | --------------------------------------------------------- |
| RN 0.62.3 / JSC / Paper                    | Passed                          | SDK fallback passed; no compatible CDP runtime advertised |
| RN 0.70.15 / Hermes / Paper                | Passed                          | SDK fallback passed; no fresh CDP claim in this run       |
| Expo 58.0.26 / RN 0.88.1 / Hermes / Fabric | Passed                          | SDK fallback and subsequent CDP console both passed       |

Each native case checks reused logger/capture handles, one fallback event, restored
console, one-time span settlement, table delivery, redacted/cyclic/accessor-safe
payloads, disabled initialization, and stale disconnect/channel behavior. The
fixture's pinned Node is used for its bundle server. RN 0.70 used isolated bundle
port 18088 because an existing Metro occupied 8088; that existing process was
preserved, and per-app debug-host preferences/ADB mappings were restored. Inspector
checks were explicitly skipped in its final SDK-only run; earlier failed attempts
are not counted as CDP verification.

Native runs use Android API 36 arm64 development APKs. They do not execute release
APKs or establish zero release bundle bytes. Production-off behavior is verified
at the packed-JavaScript boundary. Full intermediate RN/Expo version coverage,
physical iOS and release packaging remain separate work. Expo Go is unsupported.

## Reproduction and cleanup

After `pnpm build && pnpm test:sdk`, install the archive into the existing fixture
with its package manager. The probe requires an explicitly selected device:

```sh
BKB_ANDROID_SERIAL=emulator-5554 pnpm test:sdk-native rn-062
BKB_ANDROID_SERIAL=emulator-5554 pnpm test:sdk-native expo-058
BKB_ANDROID_SERIAL=emulator-5554 BKB_PROBE_METRO_PORT=18088 BKB_CDP_CHECK=skip pnpm test:sdk-native rn-070
```

The probe writes temporary setup/index/pairing inputs, then restores their hashes.
It stops only its own agent, fixture app and Metro, restores earlier ADB mappings
and debug-host settings, and records results under `.bkb-local/evidence/sdk-contract`.
Stop the Orca helper after device testing while leaving the emulator booted.
The committed summary is [SDK contract verification](../compatibility/sdk-contract-verification.json).

The existing collectors desktop smoke verifies table/span/log rendering, filters,
Pause, scoped Clear, sanitized Copy, themes, contrast, 14px text, select geometry
and zoom. No new application layout or separate console destination is introduced.
