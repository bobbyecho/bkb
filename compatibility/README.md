# Compatibility inventory

[s2-reconciliation.json](s2-reconciliation.json) records the 2026-11-21 backlog
reconciliation for BKB-014/016/017 using existing native evidence and current source.
It closes the recorded inspector/Simulator feasibility scope and records the
owner's hold on S11/BKB-053. Its physical Android follow-up links
[physical-android-native-verification.json](physical-android-native-verification.json),
which records the later authorized BKB-017 phone execution and exact limits.
Neither record starts S11 or establishes universal device compatibility.

[storage-verification.json](storage-verification.json) records S9 native AsyncStorage
and custom-provider acceptance for the same three Android fixtures. It includes
SDK/scenario/configuration/APK hashes, API/ABI, cancellation, reload isolation and
the app-side no-unexpected-writes audit. Native versions are AsyncStorage 1.17.11
for RN 0.62/0.70 and 2.2.0 for Expo 58. Other RN minors and iOS remain unverified.

[inventory.json](inventory.json) records exact published patch choices for every
RN minor from 0.62 through the stable upper bound 0.88.1, plus Expo SDK 38 through
58 and their RN pairings. Inventory-level fields remain unverified for full support.
Feature-specific native observations live in [verification.json](verification.json);
see [S2 findings](../docs/S2-FEASIBILITY.md) for their limits.

[asset-explorer-verification.json](asset-explorer-verification.json) records BKB-091
development Metro inventory and public `@bkb/core/assets` subpath bundling in the
three approved fixtures, with SDK/source/configuration hashes. This is bundler
evidence; optional registration delivery is covered by the authenticated Node SDK
harness and Electron bridge test. It adds no native-runtime or full-range claim.

[network-images-verification.json](network-images-verification.json) records the BKB-232
integrated run of native image capture on an OPPO phone (Android 11) for the RN 0.70 and Expo 58
fixtures, with detected library versions, observed values, the defects it found and an explicit
list of what did not run. RN 0.62 was built only, and iOS is not started.

Run `node scripts/inventory.mjs` with network access to refresh the inventory.
Review the resulting version changes before changing the supported target range.
The script reads npm package metadata and Expo package archives. Older Expo RN
pairings come from Expo's official historical version manifest. That manifest is
used only as mapping evidence; BKB does not download or support Expo Go binaries.

Sources and npm integrity values are stored beside each entry. A versioned Expo
native fork may differ from the community npm package with the same RN version;
retain its recorded native package reference when creating historical fixtures.

## Verification policy

The inventory pins versions; it does not prove platform or feature compatibility.
Execution results must separately identify RN patch, Expo SDK/workflow where relevant,
React, engine, architecture, platform/device type, toolchain, feature, evidence path,
and last verification date. A successful parser or declaration test is artifact
evidence, not native-runtime verification.

Use verified, limited, experimental, or unsupported only for configurations with
documented evidence. Keep untested rows explicitly unverified. Unavailable hardware,
historical repositories, or toolchains remain visible gaps rather than being
substituted with a newer runtime.

Initial probe selection:

| Fixture                                           | Purpose                                      | Current status                                                           |
| ------------------------------------------------- | -------------------------------------------- | ------------------------------------------------------------------------ |
| RN 0.62.3 / React 16.11.0 / JSC                   | Oldest community baseline and SDK delivery   | Android SDK/reload/React subtree profiler passed; debugger target absent |
| RN 0.70.15 / Hermes                               | Default-Hermes transition                    | Android SDK/console/reload/heap passed; CPU unavailable                  |
| RN 0.76.9                                         | Modern inspector/New Architecture transition | Not generated                                                            |
| RN 0.88.1                                         | Current pinned stable upper bound            | Exercised through the Expo 58 native fixture; no separate CLI fixture    |
| Expo SDK 38 / historical independent native build | Oldest Expo workflow                         | Not generated                                                            |
| Expo SDK 58 / development build                   | Current Expo workflow                        | Android development-client SDK/console/reload/CPU/heap probes passed     |

Intermediate minors and SDKs remain required release-matrix entries even if they
share adapters. Expo Go has no compatibility target.

The current generic SDK contract and production-off artifact checks are recorded in
[sdk-contract-verification.json](sdk-contract-verification.json). Its three Android
fixture runs verify the same packed SDK and explicit console fallback. Fresh CDP
console evidence is limited to the Expo run; RN 0.70's existing inspector was not
claimed as a new result. Release APK execution and zero bundle-byte overhead are
not established by the production JavaScript guard tests.
