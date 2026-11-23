# Distribution prerequisites (BKB-107)

Status: prerequisites for a download-and-run macOS app are in place. Producing, signing
and notarizing the `.dmg` is BKB-058 and stays under the S11 hold; the owner supplies
the Apple Developer ID ([decision 0004](decisions/0004-ux-redesign.md)).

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

## Not covered here

- Packaging, code signing, hardened runtime entitlements and notarization (BKB-058).
- Windows and Linux packages.
