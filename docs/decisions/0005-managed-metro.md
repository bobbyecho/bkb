# 0005: BKB runs Metro and launches the development app

Status: owner-approved on 2026-11-21.

## Context

The header still exposed Metro selection, Refresh failed against a stale endpoint, and
connecting meant running Metro in a terminal, reversing ports and pointing the app at
the right bundler by hand. The owner asked for Metro to follow the project and for a
Connect action that runs the development app and Metro inside BKB.

## Decision

1. One Metro per project. Its port lives in `bkb.local.json` (`metro.port`), chosen when
   BKB writes the pairing file and kept on later rewrites.
2. **Start/Stop Metro** runs the project's own bundler from its `node_modules`
   (`react-native start` or `expo start --dev-client`) on that port with the Node
   version the project declares (`.nvmrc`, `.node-version`), found through nvm, fnm,
   Volta, asdf or Homebrew without a login shell. Output goes to Console as the Metro
   source. A Metro already listening on that port is attached instead of replaced.
3. **Connect** starts Metro when needed, then launches the installed development build
   on the selected device pointed at that Metro (Android debug host or Expo dev-client
   link; Simulator launch argument or dev-client link).
4. **Build & install** runs the project's own tools for the selected device with their
   output in Console: `expo run:android`/`run:ios` for Expo, `run-ios` for RN CLI
   Simulators, and for RN CLI Android the Gradle task `run-android` itself runs
   (`android/gradlew installDebug` with `ANDROID_SERIAL`), because older RN CLIs build
   every variant, release included, when given a device. Connect follows a successful
   build.
5. Project scripts run only on these explicit actions, never on registration. Metro and
   builds started by BKB stop when BKB quits.

This supersedes the earlier rules that BKB never executes project scripts and that
Refresh never restarts Metro: Refresh still only reloads clients; Start/Stop is the
separate explicit control.

## Consequences

- There is no Metro selector. Refresh and Assets use the project's own Metro (the port in
  `bkb.local.json`), or its first registered endpoint when that one is not registered.
- Node and Android/iOS toolchains are discovered, not installed; missing tools are shown
  in Setup with the fix.
- Tasks: BKB-109 (port in config), BKB-110 (managed Metro), BKB-111 (Connect launch),
  BKB-112 (build and install).
