# Native compatibility fixtures

Fixtures remain outside the root pnpm workspace. Use independent package-manager
installs, lockfiles and toolchains. Install a packed SDK rather than linking source.
The root tools run under Node 22.17.0; each fixture pins its Metro Node in `.nvmrc`.

| Directory | Runtime | Metro port | Install toolchain | Native build |
| --- | --- | --- | --- | --- |
| `rn-062` | RN 0.62.3 / React 16.11.0 / JSC / Paper | 8087 | Node 14.21.3 / npm 6 | JDK 11 / Gradle 6.0.1 / SDK 28 |
| `rn-070` | RN 0.70.15 / React 18.1.0 / Hermes / Paper | 8088 | Node 16.20.2 / npm 8 | JDK 11 / Gradle 7.5.1 / SDK 31 |
| `expo-058` | Expo 58.0.26 / RN 0.88.1 / React 19.3.0 / Hermes / Fabric | 8089 | Node 22.17.0 / npm 10 | JDK 17 / Gradle 9.4.1 / SDK 37 compilation |

The owner-approved scope is exactly these three fixture projects. Do not add more
RN minors or historical Expo fixtures without a new request. This keeps development
focused; the continuous RN version range remains a target, not a verified claim.

Expo 58.0.26 and RN 0.88.1 were rechecked against the npm latest tags on 2026-11-18:
[Expo](https://registry.npmjs.org/expo/latest),
[React Native](https://registry.npmjs.org/react-native/latest).

## Prepare the packed SDK

At the repository root, with the root Node version selected:

```sh
pnpm build
pnpm test:sdk
```

Then refresh every fixture's packed SDK with one command from the repository root:

```sh
pnpm fixtures:sdk
```

It builds, packs `@bkbdev/core` and the three plugins into `.bkb-local/artifacts`, updates
the integrity of those archives in each fixture's lockfile (nothing else in the lockfile
changes) and runs `npm ci` under the fixture's `.nvmrc` Node, then prints the installed
version and archive hash. The archive version only changes at a release, so a plain `npm install` would
keep the old copy; run the script after every SDK change. Fixtures keep packed archives
instead of `workspace:` links: they are npm projects outside the pnpm workspace on Node
14/16/22, npm 6 has no workspaces, and symlinks break Metro on RN 0.62 and 0.70. The
lockfiles are version 3, which npm 6 cannot read, so RN 0.62 installs with npm 8 on Node 14.
Do not upgrade the app's React/RN to satisfy desktop dependency requirements.

Keep SDK paths, downloaded dependencies, private `bkb.config.json`, and build outputs
out of version control. `bkb.example.json` shows the file's shape with placeholder credentials; the desktop app writes the real one when you add the project.

## Build Android

S9 adds pinned AsyncStorage 1.17.11 to RN 0.62/0.70 and Expo 58's compatible 2.2.0
to the existing Expo fixture. Rebuild each APK after installing it. Storage acceptance
uses temporary scenario sources in these same three fixtures and restores App/config
hashes. Use `BKB_ANDROID_SERIAL=emulator-5554 pnpm test:storage-native <fixture>` after
building/packing/installing the current SDK. No new fixture version is introduced.

Use the installed Android SDK via `ANDROID_HOME`, and explicitly select the fixture's
JDK via `JAVA_HOME`. A task-specific `GRADLE_USER_HOME` keeps downloaded build tools
separate from unrelated applications. Run Gradle inside the fixture's `android` directory:

```sh
./gradlew :app:assembleDebug -PreactNativeDevServerPort=8088 -PreactNativeArchitectures=arm64-v8a --no-daemon --console=plain
```

Use the fixture's actual port. For RN 0.62, omit the architectures property and use
8087. Old AGP 3.5.2 cannot use the installed modern NDK. Its successful build used
an isolated SDK directory with symlinks to `build-tools`, `licenses`, `platform-tools`,
and `platforms`, exposing no NDK. Point `ANDROID_HOME` at that view. The unavailable
historical Flipper dependencies were removed from this fixture. The RN 0.70 build
retains its template configuration and packages prebuilt libraries without stripping
when the historical NDK is unavailable.

For Expo, generate Android through its own CLI before building:

```sh
node node_modules/expo/bin/cli prebuild --platform android --no-install
```

The repository fixture includes expo-dev-client. It preserves Expo's default entry
point and Metro defaults. Its explicit Babel configuration composes the default
`babel-preset-expo` with opt-in development JSX source metadata for the inspector probe. Use port 8089 for its Gradle build. Generated
native directories are ignored and regenerated through CNG. Re-run the native build
after prebuild; previous build outputs may have been removed. No Expo Go binary,
cloud service, signing account, or BKB native module is required for this Android probe.

`pnpm test:expo-prebuild` repeats prebuild and compares the checked app/native
configuration files and inspector Babel/source inputs. Build the APK afterward before running another device probe.

## Execute a native probe

At the root with Node 22 selected, set an explicit Android serial and absolute
path to the chosen fixture's Node executable:

```sh
BKB_ANDROID_SERIAL=<chosen-serial> BKB_FIXTURE_NODE=<absolute-node-path> pnpm test:native rn-062
BKB_ANDROID_SERIAL=<chosen-serial> BKB_FIXTURE_NODE=<absolute-node-path> pnpm test:native rn-070
BKB_ANDROID_SERIAL=<chosen-serial> BKB_FIXTURE_NODE=<absolute-node-path> pnpm test:native expo-058
```

The probe checks its port, starts an owned agent/Metro, writes temporary private
SDK setup, verifies the installed APK checksum, creates only its own ADB reverse
mappings, and cold-starts its fixture so an existing runtime cannot retain an old pairing. Orca finds the real button in the accessibility
tree before tapping. The probe checks SDK button/log/table/span events, console
and available runtime identity, reload identity, native process identity,
logcat and a screenshot. It does not invoke React Profiler, CPU/heap recording,
native-memory collection or energy capture. Expo uses its app-specific development URL
and a version-2 reload broadcast. Development-menu onboarding is disabled for that launch.

Cleanup stops only owned app/processes, removes owned reverse mappings, and restores
the previous local configuration. Stop the Orca device helper when done; leave the
device booted. Do not run concurrent interactive probes on the same device.

Evidence is written to `.bkb-local/evidence/<fixture>/<run>/`. Record a successful
result with `node scripts/record-probe.mjs <result.json>`. The command accepts only
successful version-2 results. When replacing an older fixture entry, it preserves
that entry in `historicalConfigurations`; old evidence files are unchanged. No CPU
profile artifact is generated. A local path/checksum is reproducibility evidence,
not a hosted CI result. These files are developer compatibility records, separate
from the excluded user-facing diagnostic export.

`pnpm test:probe-contracts` checks real WebSocket command traffic, native collection
against a controlled command runner, and recording in a temporary workspace. It
runs after build in `pnpm check` and CI. It does not execute a native app or prove
device compatibility. Following profiling removal, the three App.js entries passed
their installed development/production Babel pipelines; native runs have not been
repeated against these revised sources. Earlier evidence retains its source hashes.

## Compatibility boundaries

`pnpm test:fixture-babel` exercises the RN 0.62 real Metro transformer and catches
the Symbol traversal failure. The fixture's preset option and native Symbol checks
are explained in [S2 findings](../docs/S2-FEASIBILITY.md).

These fixtures prove only their recorded configurations. Other minors, Expo SDKs,
historical independent Expo native builds, iOS, physical devices, full inspector
integration and release builds remain separate gates. Profiling is excluded.
Preserve independent environment manifests; add no fixture projects without a new
owner request.

## Android element inspector probe

`pnpm test:inspector-babel` checks development metadata plus production/dependency
exclusion in the installed RN 0.70 and Expo Babel pipelines.
`BKB_ANDROID_SERIAL=<serial> BKB_FIXTURE_NODE=<absolute-node-path> pnpm test:inspector rn-070`
(or `expo-058`) adds a real Electron captured-frame preview and invokes VS Code
through default/remapped shortcuts and a visible action. It uses isolated run-local
preferences. This is a fixture-only probe, not the desktop inspector panel or a
published debug SDK. The custom logging SDK is unchanged. See
[scope, source contract, and reproduction](../docs/ANDROID-INSPECTOR-PROBE.md).

## Images native acceptance

The existing fixtures now include an opt-in ImageScenario using the packed SDK.
The normal disabled example does not enable it. The Images probe temporarily enables
that scenario, restores the original private setup, and starts a controlled HTTP
image server. It compares tracked and plain component request counts, callback counts,
refs, local/remote/error/repeated/list/source-change/unmount outcomes, Expo cache hits
and JS reload ownership. It records exact SDK/scenario/agent hashes and rejects a
stale installed image SDK. RN Android normalized progress is excluded from bytes.

```sh
BKB_ANDROID_SERIAL=<chosen-serial> pnpm test:images-native rn-070
BKB_ANDROID_SERIAL=<chosen-serial> pnpm test:images-native expo-058
BKB_ANDROID_SERIAL=<chosen-serial> pnpm test:images-native rn-062
```

The probe locates each fixture's Node through its pinned `.nvmrc` in the local nvm
installation. SDK archive installation and native APK building remain explicit setup.
Expo adds expo-image 58.0.18 and requires rebuilding the app-specific APK; native
autolinking resolves it without replacing Metro/Babel configuration. See
[Images setup/limits](../docs/IMAGES.md) and
[recorded Android evidence](../compatibility/images-verification.json). These results
are separate from the earlier generic native and inspector probes.


## iOS Simulator binding

The existing RN 0.70 fixture has a verified Hermes/Paper iOS Simulator 18.5 build
with Xcode 16.4 and CocoaPods 1.17.0. Its iOS Podfile disables Flipper; no BKB native
module is required. Build/install with `BKB_IOS_UDID=<UDID> pnpm simulator:build rn-070`
after attaching the chosen Simulator. The script uses the fixture's pinned Node,
com.bkbhermes bundle ID and Metro port 8088. Run
`BKB_IOS_UDID=<UDID> pnpm test:simulator-binding` for nonce proof, native logs and
JS/native/Simulator lifecycle checks. The probe shuts down its Simulator and restores
App/index/pairing inputs. Other iOS fixture combinations remain unverified. See
[Simulator binding and coverage](../docs/SIMULATOR-BINDING.md).
