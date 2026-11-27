# Distribution prerequisites (BKB-107)

Status: prerequisites for a download-and-run macOS app are in place, and `pnpm package:mac`
([Packaging](#packaging)) builds the `.dmg` files. The owner supplies the Apple Developer ID
([decision 0004](decisions/0004-ux-redesign.md)); signing and notarization are not yet verified
because they need that certificate on the build Mac.

## Runtime bundle

`pnpm build` writes everything the desktop app loads at runtime to `apps/desktop/dist`
and then runs [`scripts/check-bundle.mjs`](../scripts/check-bundle.mjs), which fails the
build when a file is missing or the scrcpy server hash differs. A package must copy the
directory unchanged.

| Path                                            | Purpose                                                           |
| ----------------------------------------------- | ----------------------------------------------------------------- |
| `main.cjs`, `preload.cjs`, `renderer/`          | Electron main process, preload bridge, UI                         |
| `agent.cjs` and other `*.cjs` workers           | Local agent (Electron utility process; no Node.js install needed) |
| `darwin-process`                                | macOS helper for Simulator process binding                        |
| `protos/emulator_controller.proto`              | Android Emulator gRPC definition (Apache 2.0)                     |
| `scrcpy/scrcpy-server-v5.0.1`, `scrcpy/LICENSE` | Physical Android mirror and input (Apache 2.0, SHA-256 pinned)    |
| `app-icon.png`                                  | Development Dock icon; packages use `assets/brand/app-icon.icns`  |
| `licenses/fonts/`                               | Font licences                                                     |

## Tools found on the machine

Apps started from Finder or a `.dmg` inherit launchd's `PATH`
(`/usr/bin:/bin:/usr/sbin:/sbin`). At startup the main process appends Android
platform-tools directories that contain `adb`
([`tool-paths.ts`](../packages/agent/src/tool-paths.ts)): `$ANDROID_HOME`,
`$ANDROID_SDK_ROOT`, `~/Library/Android/sdk`, `~/Android/Sdk`, the Homebrew
command-line tools location, `/opt/homebrew/bin` and `/usr/local/bin`. Existing `PATH`
entries keep their order. The agent inherits the result and reports the resolved
`adb` and `xcrun` in the snapshot; Setup shows a "Tools" row with the path or the fix.

Verified on 2026-11-21 by launching the built app with only the launchd `PATH`: `adb`
resolved from the Homebrew command-line tools and `xcrun` from `/usr/bin`.

- `adb` is not bundled: the Android SDK licence restricts redistribution.
- `xcrun simctl` comes with Xcode.
- Android Emulator gRPC needs no tool: BKB reads the emulator's discovery file.

## First run

With no registered project, BKB opens Setup. When the first app runtime connects during
that onboarding, it switches to Console. Adding a project needs the two edits described
in [Connections](CONNECTIONS.md#project-setup); BKB writes `bkb.config.json` itself.
Nothing from the project is copied into the app bundle.

## Packaging

`pnpm package:mac` writes one DMG per architecture to `.bkb-local/release/<version>/`:
`BKB-arm64.dmg` and `BKB-x64.dmg`. The file names carry no version on purpose, so
`releases/latest/download/BKB-arm64.dmg` always points at the newest build; the version is the
release tag, the volume name (`BKB 1.0.0`) and the README badge. It stages a copy of the runtime bundle
(`.bkb-local/stage`: no source maps, which hold the build machine's paths), adds an app
`package.json`, the license and a universal `darwin-process`, then runs electron-builder
([scripts/release/mac-package.mjs](../scripts/release/mac-package.mjs)).

- **Real files, no asar.** The agent runs the helper, `adb push` sends the scrcpy server and Electron
  forks the agent, so none of them can live inside an archive.
- **Minimum macOS 13.0**, the minimum of Electron 45. The helper is compiled for both architectures
  with that deployment target; a plain `swiftc` build requires the OS of the Mac that made it
  (macOS 15 here), which would not start on macOS 13 or 14. `verifyApp` fails the build when the
  helper needs a newer OS than the app, or when Electron's minimum rises above `MINIMUM_MACOS`.
- **Signing:** the `Developer ID Application` certificate in the login keychain (set
  `BKB_SIGN_IDENTITY` when there are several), hardened runtime, the two entitlements in
  [assets/mac/entitlements.plist](../assets/mac/entitlements.plist) (JIT and unsigned executable
  memory, which V8 needs) and no App Sandbox.
- **Notarization:** after signing, `scripts/release/notarize-app.cjs` submits the app with the
  notarytool keychain profile named by `BKB_NOTARY_PROFILE` (default `bkb-notary`; create it once
  with `xcrun notarytool store-credentials bkb-notary`) and staples the ticket, then the signed DMG
  is built around the stapled app.
- **Checks:** each DMG is mounted and the app must have the right bundle ID and version, the right
  architecture, a universal helper with a compatible deployment target and, when signed, a valid
  deep signature, the hardened runtime, Gatekeeper approval and a stapled ticket.
- `--unsigned` skips signing and notarization to test the packaging. `pnpm release --unsigned` never publishes it; `pnpm release --unnotarized` does, for the owner's team, with the first-open steps in the notes. `pnpm package:mac:unnotarized` builds the same DMGs without a release.
  `--skip-build` reuses the existing `apps/desktop/dist`.

## Not covered here

- Windows and Linux packages.
- Auto-update.
