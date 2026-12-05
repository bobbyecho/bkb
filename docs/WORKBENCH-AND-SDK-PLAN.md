# Workbench shell, Plugins and SDK simplification plan

Note (decision 0011, 2026-12-06): the Images tab and `@bkbdev/core/images*` described below were
removed. This record keeps the history. See [decision 0011](decisions/0011-network-images-replace-images-tab.md).

Status: **draft for owner review, revision 2, dated 2026-11-23. Nothing in this plan is
implemented or approved for implementation.** It collects every decision made in the
planning conversation after the Metro/Connect/Build & install work (BKB-109 through
BKB-112), plus the corrections from the critical review of revision 1 (section 23). When
approved, it becomes `docs/decisions/0006-workbench-shell-and-plugins.md` (part A) and
`docs/decisions/0007-core-sdk-and-plugins.md` (part B), and its tasks move into `TODO.md`.

How to read it: section 1 lists decisions and remaining assumptions. Part A (sections
3–8) is the desktop UI. Part B (sections 9–17) is the SDK. Section 18 is the phase order.
Sections 19–22 cover risks, verification, scope limits and the documents that change.
Section 23 lists what changed after the review.

## 1. Decisions and assumptions

### Decided by the owner

| #   | Decision                                                                                                                                                                                                                                                 |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1  | The left sidebar no longer has an Inspect group or a Preview entry. A full-height device panel on the right holds everything about the device preview.                                                                                                   |
| D2  | The device panel can be minimized (closed) and the preview feature can be switched off entirely.                                                                                                                                                         |
| D3  | The header is redesigned to be more compact and still intuitive. The command trigger stops being an input-shaped control and gets a simpler visual.                                                                                                      |
| D4  | The window gets bigger: both the default size and the minimum size (owner, 2026-11-23).                                                                                                                                                                  |
| D5  | Reload app leaves the header. It lives in the device panel and works with Cmd+R.                                                                                                                                                                         |
| D6  | Reload stays visible but is disabled when no app is connected (done in commit `8aceb3a`).                                                                                                                                                                |
| D7  | The Inspect tab, when the app has no inspector, shows a short actionable block with a Copy setup button. The preview stays usable.                                                                                                                       |
| D8  | The Device select lists real devices only. Already done (`1a3b31c`).                                                                                                                                                                                     |
| D9  | The Metro selector is removed. Already done (`9730f62`).                                                                                                                                                                                                 |
| D10 | SDK packages: `@bkb/core` plus separate `@bkb/plugin-*` packages (for example `@bkb/plugin-renders`). `@bkb/plugins/<name>` is not used, because it is not a valid npm package name.                                                                     |
| D11 | Setup touches one Babel plugin entry and one entry-file line, `import '@bkb/core/register'`. The word "start" is not used. (Section 10 lists the full honest step list.)                                                                                 |
| D12 | The SDK configuration file is named `bkb.config.json`, at the project root by default, replacing `bkb.local.json`. A different path or name is optional. The name stays even though it holds a token (D25).                                              |
| D13 | BKB plugins are enabled only by listing their full package names in the Babel plugin options. BKB plugins are never detected from `package.json`.                                                                                                        |
| D14 | The Babel plugin acts only in development. Release builds receive no configuration, no token and no plugin code.                                                                                                                                         |
| D15 | Feature flags are never stored in `bkb.config.json`. BKB shows a feature as active only when the running app reports it.                                                                                                                                 |
| D16 | Storage (AsyncStorage), the asset registry, image observation and native Android network capture work automatically once the SDK is active, with no extra code from the developer.                                                                       |
| D17 | Native Android network capture must be provably a no-op in release builds.                                                                                                                                                                               |
| D18 | iOS native verification (including the iOS release no-op check) comes later. Android first.                                                                                                                                                              |
| D19 | A Plugins section in the sidebar, separate from the main tools. Re-renders moves there. Active shows a green check icon; not set up shows a small "Setup" label. Clicking it explains setup.                                                             |
| D20 | Zustand, react-query and similar plugins are ideas for later. They are not planned here beyond making room for them. **Superseded on 2026-11-24 by [decision 0008](decisions/0008-state-plugins.md): Zustand and React Query shipped.**                  |
| D21 | Images should behave like network capture where possible ("by type image"), not only by inspecting `Image`/`expo-image`. Section 14 splits this in two layers.                                                                                           |
| D22 | BKB may add `--reset-cache` automatically to a Metro it runs when the Babel configuration changed.                                                                                                                                                       |
| D23 | The rule that the logging SDK must not be coupled to storage or image libraries is revised: detection of third-party libraries lives in the Babel plugin, never in the core SDK.                                                                         |
| D24 | Native Android capture is real only in the `debug` build type. Every other build type, `debugOptimized` and custom types included, is a no-op (owner, 2026-11-23).                                                                                       |
| D25 | The file name stays `bkb.config.json` (owner, 2026-11-23). BKB compensates with `.gitignore` handling and a warning when the file is tracked by git (section 10).                                                                                        |
| D26 | Superseded 2026-11-27 (owner): Connect no longer opens the device panel; it stays as the developer left it. Before: Connect opened the device panel and started the live preview right away, on emulators and physical phones alike (owner, 2026-11-23). |

### Assumptions (change them during review if wrong)

| #   | Assumption                                                                                                                                                                                     |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A2  | Panel open/closed state, panel width and the "Device preview" switch are saved between sessions (today layout is session-only).                                                                |
| A3  | The header doubles as the macOS title bar (`titleBarStyle: 'hiddenInset'`), removing the separate "Dev Tools" title row.                                                                       |
| A4  | Window: default 90% of the display work area capped at 1760×1100; minimum 1280×800; both clamped to the display work area; the last size and position are remembered.                          |
| A5  | Cmd+R with the panel closed or switched off still reloads the app and shows a small notification with the result.                                                                              |
| A6  | `bkb.local.json` is renamed to `bkb.config.json` by BKB on the developer's machine, without a transition period, because no release exists yet.                                                |
| A7  | Console and JS network capture are on by default in development, each with an off switch, under the duplicate rules of section 13. Re-renders is opt-in through its plugin.                    |
| A8  | The off switches for built-in features are Babel plugin options (for example `network: false`), not entries in `bkb.config.json`. A code-level `startBkb(options)` stays an advanced fallback. |
| A9  | Source navigation metadata and image markers are produced by the same Babel plugin, each with an off switch.                                                                                   |
| A10 | The option key that lists BKB plugins is `bkbPlugins`, not `plugins`, so it cannot be confused with Babel's own `plugins` key.                                                                 |

(A1 was replaced by D26.)

## 2. Context: work already shipped in this redesign

| Commit    | Result                                                                                           |
| --------- | ------------------------------------------------------------------------------------------------ |
| `664803e` | Connect starts or attaches Metro and opens the installed development app (BKB-111).              |
| `f5b5a2a` | Build & install through the project's own tools, output in Console (BKB-112).                    |
| `9730f62` | Metro selector removed. Refresh and Assets use the project's own Metro.                          |
| `8aceb3a` | Refresh disabled without a connected app. Idle Metro endpoints are forgotten at startup.         |
| `1a3b31c` | Device select lists real devices; "Select device" placeholder; one connected device auto-picked. |
| `18350e7` | Devices are discovered at startup and refreshed every five seconds.                              |

Uncommitted in the working tree right now:

- `packages/sdk/src/index.ts`: `createLogger` warns when it returns an existing logger and an
  inspector was requested. Recommended: commit it on its own now, with a unit test, because
  it still protects `createLogger` and `startBkb(options)` users after the SDK changes.
- `packages/sdk/README.md`: one paragraph about logger creation order (same commit).
- `apps/desktop/src/main/inspector-service.ts`: reworded error for a missing inspector.
  Superseded by the inspector-not-active block of BKB-115.
- `fixtures/rn-070/index.js`: the owner's own `startBkb` edit. Fixture changes are never committed.

## Part A: desktop workbench

## 3. Window

- Default: 90% of the display work area, capped at 1760×1100.
- Minimum: 1280×800 (today 960×640), clamped to the display work area so a smaller display
  never gets a window larger than the screen.
- Remember the last size and position; if the saved position is off-screen (display removed),
  center on the primary display.
- Consequence to accept: BKB can no longer be made narrow enough to sit beside an emulator
  window on a laptop screen.
- The earlier rule "close the panel below 1100 px" is dropped; the minimum makes it unreachable
  except on small displays, where the panel keeps its own 320 px minimum.

## 4. Left sidebar

- Remove the Inspect group and its Preview entry.
- Groups become: Logs (Console, Native Logs), Runtime data (Network, Images, Storage,
  Re-renders until BKB-117 moves it), Build (Assets, Bundle Analysis), then Setup and
  Preferences at the bottom. The Plugins group arrives with BKB-117.
- Shortcuts Cmd+1 through Cmd+9 are derived from the tool list. Removing Preview shifts them
  (Cmd+1 becomes Console). Update the shortcut tests and the command palette hints.
- Cmd+B still toggles the sidebar; below 1200 px it becomes the compact menu, as today.

## 5. Right device panel

A full-height panel from below the header to the status bar, with its own scroll. It holds
only device preview content.

**Top bar, one row:** device name and app name, a Live indicator, **Reload** (Cmd+R), the
**Inspect** toggle, and a "⋯" menu with About and a manual "Verify device and process". "Refresh
devices" is removed because devices are discovered automatically.

**Screen:** directly under the bar, filling the panel width. Hover shows the component
overlay; click selects the component. Touch and key input keep working where the backend
supports it.

**Component panel:** appears under the screen only after a selection: component name, file
and line, "Open in editor". With no selection it is not shown.

**Inspector not active:** a short block, "Inspector is not active in this app", one sentence
about the cause, and **Copy setup**. Copy setup copies the setup of section 10. Until the
SDK work lands, it copies the current `startBkb` snippet. The screen stays usable; only
Inspect is disabled.

**Problem messages** (no device, binding not verified, inspector not active) share one
pattern: short title, one sentence, one action.

**Connect and the panel (D26, superseded 2026-11-27):** Connect no longer opens the panel. It
stays open or closed as the developer left it; the header toggle and Cmd+P open it, and the
live preview starts when it is open. A failed Connect still shows in the workspace error banner.

**Hiding the panel, two levels:**

1. Minimize (close): a toggle in the header and Cmd+Option+B. While closed, streaming stops,
   so nothing runs against adb, scrcpy or the emulator. Reopening starts it again.
2. Switch off the feature: a "Device preview" switch in Preferences. When off, the panel,
   its toggle and all streaming are gone, and Connect does not open it. Reload (Cmd+R and the
   command palette) still works.

**Device and process binding no longer depends on the panel.** Native Logs needs a verified
binding, which today is only reachable from Preview. Connect already knows the device and the
app, so it verifies the binding automatically after the app connects. A manual "Verify device
and process" stays in Setup (and in the panel's "⋯" menu), so switching the preview off never
blocks Native Logs.

**Persistence (assumption A2):** open state, width and the switch go into the saved
presentation preferences. They are view preferences, not connection state.

**Width:** draggable between 320 and 720 px, with keyboard resize on the splitter.

## 6. Reload app

- The header Refresh button is removed. **Reload** sits in the panel's top bar and is
  disabled, with a tooltip reason, when no app is connected (current behavior in
  `refresh-selection.ts`).
- **Cmd+R** works everywhere in the app, also with the panel closed or switched off. It is
  the existing configurable refresh shortcut; nothing may depend on a button being mounted.
- Command palette: "Reload app" with the shortcut hint, "Show/Hide device panel", and the
  existing "Build & install".
- The result of a reload is shown in the panel. With the panel closed or off, a small
  notification shows it (assumption A5).
- Reload still reloads only the selected development client. It does not touch Electron,
  an external Metro or caches.

## 7. Compact header

Today the header has a wordmark, labelled select columns, Connect, Refresh and a wide
input-shaped command trigger, about 72 px tall. Target: one row of about 48 px.

```
[logo] [Project ▾][folder] [Device ▾] [Connect]  ········  [search ⌘K]  [panel toggle]
```

- Labels move inside the controls (placeholder text and `aria-label`), so the smoke tests
  that find "Project" and "Device" by label keep working.
- The command trigger becomes a small button: a search icon and a keycap `⌘K` with a heavier
  font weight than the label text. Tooltip: "Search or run a command". The palette still
  opens centered.
- Connect stays the single success-variant action. Refresh and the Metro selector are gone.
- The header doubles as the title bar (`hiddenInset`, assumption A3). Traffic lights get an
  inset; the empty header area is a drag region and every control is `no-drag`.
- All text stays at least 14 CSS px (DESIGN.md).

## 8. Plugins section in the sidebar

- A sidebar group named **Plugins**, separate from the main tools. Re-renders moves there in
  BKB-117. It is an explicit small list (id, label, status function, setup page), following
  the existing `toolDestinations` pattern. It is not a plugin framework.
- Status markers, from what the selected running app reports (D15):
  - **Active:** green check icon. The app reports the capability (for example renders
    `available`).
  - **Setup:** small label. An app is connected and does not report it.
  - **No marker (neutral):** no app is connected, so the status is unknown. Showing "Setup"
    here would be wrong for a plugin that is installed but whose app is simply not running.
- After a reload or reconnect the status is recomputed from the new connection. No file is
  read to decide it.
- Clicking an item marked "Setup" opens a setup page: what the plugin does, the steps, a
  copyable snippet, the current status. Clicking an active item opens the tool.
- Setup steps for Re-renders:
  1. `pnpm add -D @bkb/plugin-renders`
  2. Add `'@bkb/plugin-renders'` to `bkbPlugins` in the `@bkb/core/babel` entry.
  3. Restart Metro (BKB offers "Restart Metro"; section 16) and reload the app.
- The existing "not set up" marker mentioned in DESIGN.md (BKB-101) is checked first and
  reused if it already exists.

## Part B: SDK

## 9. Review of the current SDK

1. Twelve public subpaths (`auto`, `inspector`, `network`, `renders`, `images`, `images/react`,
   `images/automatic`, `images/babel`, `assets`, `storage`, `metro-reporter`, root). The
   developer wires many pieces by hand: `installNetworkCapture`, `createRenderObserver`,
   `installConsoleCapture` and each provider.
2. Creation order hazard. `createLogger` returns the first logger created for the same app.
   ES imports run before the importing file's own code, so a module-level `createLogger` in
   `App.js` beats `startBkb` in `index.js`. The app then connects without an inspector or a
   reload callback and nothing says so. Reproduced against a mock server.
3. The configuration has to be imported and passed by hand, with the repeated
   `{...configuration, enabled: __DEV__ && configuration.enabled}` pattern.
4. **Security, existing today:** that pattern is a static import of the configuration file.
   Metro bundles a static import into every build, release included, whatever the `__DEV__`
   guard says. Release bundles of apps that follow today's README contain the token. The
   SDK work fixes this; until then, the README should say so.
5. `startBkb` requires the app to pass `ReactNative`.
6. Network and console capture, the main reasons to use BKB, are opt-in.
7. The README is a long reference with internal task IDs and "under verification" wording;
   the quick start is only the first few lines.

## 10. Target usage

Honest step list for a React Native CLI app:

1. Install: `pnpm add -D @bkb/core` (and any `@bkb/plugin-*`).
2. `babel.config.js`:

   ```js
   plugins: [['@bkb/core/babel', { bkbPlugins: ['@bkb/plugin-renders'] }]];
   ```

3. Entry file, first import:

   ```js
   import '@bkb/core/register';
   ```

4. Connect the project in BKB. BKB writes `bkb.config.json` and starts Metro with a reset
   cache the first time (section 16).
5. Build the app once (Build & install in BKB), because the native Android part needs a
   native rebuild after installing the package.

Expo variations:

- Expo projects without `babel.config.js` (it is optional since SDK 50) must create one with
  `babel-preset-expo` plus the BKB entry.
- Expo Router apps (`"main": "expo-router/entry"`) have no own entry file. They need a small
  `index.js` that imports `@bkb/core/register` first and then `expo-router/entry`, with `main`
  pointing at it. Our Expo fixture uses its own `index.js`, so this case must be checked
  separately (spike 9).

Configuration file:

- Default location: `bkb.config.json` next to Metro's `projectRoot` (not Babel's working
  directory, which can be a monorepo root). Optional override: the plugin option `config` or
  the `BKB_CONFIG` environment variable.
- It holds pairing data only: project, connection (endpoint and token), app, Metro port.
- Because the name looks like a committed file (D25), BKB adds it to `.gitignore` when it
  writes it, and Setup shows a warning with a fix when `git ls-files` reports it as tracked.

API:

- `createLogger`, `log`, `table` and `span` stay available from `@bkb/core`.
- `startBkb(options)` remains an advanced code-level entry. It must never require the
  configuration file statically (point 4 of section 9).

## 11. How the Babel plugin works

**When it acts.** Only when the caller is Metro building a development bundle
(`api.caller`, Metro's `dev` flag). Everything else is a no-op: release bundles, Jest
(`NODE_ENV=test`), other bundlers and tools that load the project's Babel configuration.
Checking only for `production` is not enough, because Jest would then inject configuration
and add source metadata to every component and break snapshot tests. Spike 1 confirms which
caller information Metro passes on RN 0.62, 0.70 and the current Expo SDK.

**What it does in a development Metro bundle:**

- Rewrites the `@bkb/core/register` module:
  - a `require` of the configuration file, by absolute path, only if the file exists at
    transform time;
  - an import of each package in `bkbPlugins`, by absolute path resolved from the project
    root. Resolving from inside `node_modules/@bkb/core` would fail with pnpm's isolated
    layout, where `@bkb/core` cannot see `@bkb/plugin-renders`;
  - the built-in options (`console`, `network`, `nativeNetwork`, `inspector`, `reload`,
    `source`, `images`, `storage`, `assets`, all defaulting to on).
- Adds source metadata for jump-to-code and the image markers (section 14), each with an off
  switch.

**Why `require` and not inlined contents.** Metro's transform cache does not know that a
configuration file changed. Inlined contents would keep a stale token or endpoint until the
cache is reset. A `require` of the file makes Metro track it as a dependency. To prove in
spike 3.

**Missing configuration file.** `babel.config.js` and the entry line are committed;
`bkb.config.json` is not. A teammate without BKB must still be able to run the app. When
the file does not exist at transform time, the plugin injects nothing and `register` prints
one line ("BKB is not paired on this machine") and does nothing else. When the file appears
later, the cached `register` transform is stale; BKB's own Metro handles this with a reset
cache (section 16), and Setup tells developers with an external Metro to restart it with
`--reset-cache`.

**Without the Babel plugin.** If `register` is imported but the plugin is missing, it prints
"BKB configuration was not injected, add the Babel plugin" and does nothing else.

**Release.** `register` is compiled as an empty module, so the entry line costs only a tiny
module in the bundle. Runtime code is also guarded by `__DEV__`.

**Detection rules (clarifies D13 and D23).** BKB plugins are never detected; only
`bkbPlugins` enables them. Third-party libraries used by built-in features (AsyncStorage,
`expo-image`) are detected from the project's `package.json` by the Babel plugin, so the
core SDK never imports them.

## 12. Packages and naming

- `@bkb/core`: replaces the current `@bkb/sdk` name. `@bkb/core/register`, `@bkb/core/babel`,
  the logging API, the built-in features and the Android library (section 15).
- `@bkb/plugin-renders`: Re-renders, extracted from the SDK so that installing and listing it
  is what enables it.
- Further plugins (`@bkb/plugin-zustand`, `@bkb/plugin-react-query`) are ideas only and are
  not scaffolded (repository rule: no empty packages).
- Repository layout may group plugin sources as `packages/plugins/<name>`.
- Renaming `@bkb/sdk` touches documents, fixtures, the "Copy SDK setup" snippets in the app,
  scripts (`sdk-artifact`), tests and the README. It is one mechanical phase of its own.
- Shipping an Android library turns `@bkb/core` into a package with native code. Autolinking
  picks it up; whether autolinking includes `devDependencies` on RN 0.62, 0.70 and the
  current Expo SDK is checked in spike 8.

## 13. Feature matrix

### On by default in development

| Feature                 | What happens at startup                                                                                                                           | Off switch             |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| Connection to BKB       | WebSocket to BKB with automatic reconnect. No configuration means no connection and one clear line.                                               | none (core)            |
| Console                 | Forwards `console.log/info/warn/error` to Console. Original output is kept. Duplicate rule below.                                                 | `console: false`       |
| Network (JS)            | Hooks `fetch` and XHR. Bounded, redacted previews of headers and text/JSON bodies. Binary and stream bodies are never read. Duplicate rule below. | `network: false`       |
| Element inspector       | Root view wrapper through `AppRegistry.setWrapperComponentProvider`. Composition with an app's own wrapper provider is spike 6.                   | `inspector: false`     |
| Reload                  | Registers `DevSettings.reload()` for the Reload button and Cmd+R.                                                                                 | `reload: false`        |
| Runtime info            | Reads RN version, Hermes and workflow for Setup. Modifies nothing.                                                                                | none                   |
| Native binding marker   | Answers only when BKB asks to verify the device and process. Passive.                                                                             | none                   |
| Source metadata         | Adds file and line information to components for jump-to-code.                                                                                    | `source: false`        |
| Images, component layer | Observes `Image`, `ImageBackground` and, when installed, `expo-image`.                                                                            | `images: false`        |
| Storage (AsyncStorage)  | When `@react-native-async-storage/async-storage` is installed, a read-only provider is wired. Other stores still need an explicit provider.       | `storage: false`       |
| Asset registry          | Reads the React Native asset registry at runtime. Its import path differs across RN versions (spike 5).                                           | `assets: false`        |
| Native Android requests | Debug-only OkHttp interceptor (section 15). Covers images and native libraries that bypass JS. Needs one native rebuild.                          | `nativeNetwork: false` |

### Duplicate rules

- **Network.** React Native's `fetch` goes through XHR and then OkHttp, so the JS hook and
  the native interceptor see the same request. `docs/NETWORK.md` today asks developers to
  choose one. With both on by default: the JS collector owns requests made through React
  Native's networking module (it has the JS-side body previews); the native interceptor
  records only requests that did not come from that module (images, native SDKs). How the
  interceptor recognizes networking-module requests is spike 10. If it cannot, the default
  becomes JS only and native capture becomes opt-in.
- **Console.** Metro prints the app's console output in its terminal on React Native versions
  that forward client logs, and BKB already shows Metro output in Console. With SDK console
  capture on, every `console.log` would appear twice. Rule: for a runtime whose SDK console
  capture is active, Console hides Metro's forwarded client-log lines and keeps Metro's own
  bundler messages. Which RN versions forward client logs, and how to tell those lines apart,
  is spike 11.

### Opt-in through `bkbPlugins`

| Feature    | Why opt-in                                                                                                                                                                                                                          |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Re-renders | The observer records committed work for the whole tree, which costs CPU on every commit while tracking runs. (The inspector also reads React's devtools hook, so the hook itself is not the reason.) Tracking starts only from BKB. |

### Not part of the main path

- Other storage providers (MMKV, SQLite, Realm): explicit provider, advanced.
- Metro reporter and middleware: BKB runs Metro itself and reads its output. Advanced subpath.

## 14. Images in two layers

React Native's `Image` loads through native code (Fresco on Android, `RCTImageLoader` on
iOS), not through `fetch` or XHR. A JavaScript network hook alone never sees those loads,
and `docs/DEVELOPMENT-TOOLS.md` already records that native image pipelines must not require
fetch/XHR interception. The Images tab also shows natural versus display size and the
component's source location, which only the component side can know.

| Layer                    | Source                                                                                  | Provides                                    | Coverage                                |
| ------------------------ | --------------------------------------------------------------------------------------- | ------------------------------------------- | --------------------------------------- |
| A: network-like, by type | Native interceptor (Android OkHttp, later iOS URLSession) filtering `image/*` responses | URL, status, timing, byte size              | Every image library, FastImage included |
| B: component level       | The Babel plugin marks `Image`, `ImageBackground` and `expo-image`                      | Display size, source location, load outcome | RN `Image` and `expo-image`             |

- Layer B comes first and needs no developer declaration.
- Layer A shares the native work of section 15. Until then only layer B is automatic.
- The Images tab merges rows from both layers when the URL matches. With layer A only, a row
  appears without display size and source location.
- Layer A sees only network fetches. Images served from Fresco's memory or disk cache produce
  no request, so layer A undercounts repeated loads; layer B still sees them.
- Whether the OkHttp interceptor sees Fresco's image requests is unproven (spike 8).

## 15. Native Android network and no-op release

**Starting point.** `docs/NETWORK.md` already documents debug-only Java sources
(`BKBNetworkInterceptor`) under `@bkb/sdk/network/android`, verified with the RN 0.70.15
fixture in metadata-only mode, which developers add to their debug source set by hand. This
work packages that code so it is linked automatically instead of copied.

**Design (D24).** The package ships an Android library whose real interceptor and initializer
exist only in the `debug` build type. Every other build type is an empty stub with no manifest
entries:

- `release`: stub.
- `debugOptimized`: stub. Current React Native (the Expo fixture runs RN 0.88.1, whose
  `ReactAndroid` defines `debugOptimized`) has this build type, so without it the app's
  `debugOptimized` build would fail to resolve the library.
- Custom app build types (for example `staging`): Gradle cannot match them to a library build
  type on its own. The build stops with a message that names the fix,
  `matchingFallbacks = ['release']`, which selects the stub. It never silently picks the real
  code. This is the one place where the developer may have to add a line, and only if they
  use custom build types.

**Risks to resolve in the spike:**

- Autolinking links the library into every variant; the stubs must carry no provider,
  initializer or interceptor class.
- An app that sets its own `OkHttpClientFactory` can conflict with the interceptor.
- Whether the interceptor sees Fresco image requests and can tell networking-module requests
  apart (duplicate rule, section 13).

**Proof, required before the feature may be claimed (D17).** A new script, for example
`pnpm test:release-noop`, runs on the Android fixtures:

1. Build the `release` APK (and `debugOptimized` where the fixture has it) and check that no
   BKB interceptor class exists except the stub.
2. The merged manifest of those variants contains no BKB provider or initializer.
3. The release JavaScript bundle (Hermes bytecode included) contains no token, no endpoint and
   no BKB connection string.
4. Install and run the release app on the emulator with BKB running: it starts, no `adb
reverse` mapping for BKB is needed, and BKB's agent records no connection attempt.

The proof covers the fixtures. It cannot cover every possible build configuration. iOS
(`#if DEBUG` around the implementation and a symbol check) is deferred (D18).

## 16. Metro cache and the Plugins setup

- Changing the Babel configuration normally needs a Metro restart with a reset cache. That
  is standard React Native and Expo behavior.
- For a Metro that BKB runs, BKB stores a hash of the Babel configuration files
  (`babel.config.js`, `babel.config.json`, `.babelrc`, the `babel` key of `package.json`) and of
  whether `bkb.config.json` exists. When the hash changed since the last start, BKB adds
  `--reset-cache` and prints the reason in Console, because the next bundle is slower (D22).
- The Plugins setup page and Setup offer a **Restart Metro** action. For an external Metro the
  page states the step.
- `bkb.config.json` holds pairing data only. Options never go there.

## 17. Spikes (run first, not committed)

1. Which caller information Metro passes to Babel (name, dev flag) on RN 0.62, RN 0.70 and the
   current Expo SDK, and that the plugin is a no-op under Jest.
2. The project's Babel configuration applies to `@bkb/core/register` inside `node_modules`,
   including with pnpm's isolated layout; changing `bkbPlugins` invalidates its cache entry.
3. A `require` of the configuration file by absolute path is tracked as a Metro dependency;
   editing the file reloads it; without the file, bundling still succeeds.
4. Third-party detection from `package.json` (AsyncStorage, `expo-image`) produces correct
   imports and nothing when the library is absent.
5. The RN asset registry import path on 0.62, 0.70 and the current Expo SDK.
6. Composing the inspector's root wrapper with an app's own `setWrapperComponentProvider`, or
   warning clearly when it would replace one.
7. Console and network capture together with an app that logs heavily: overhead and
   backpressure.
8. Android library build types (`debug` real, `release` and `debugOptimized` stubs) through
   autolinking on RN 0.62, 0.70 and Expo prebuild; autolinking of `devDependencies`; whether
   the OkHttp interceptor sees Fresco requests.
9. Expo Router entry: an `index.js` that imports `@bkb/core/register` and then
   `expo-router/entry` (no fixture has Expo Router; use a temporary copy, not a new fixture).
10. How the native interceptor recognizes requests from React Native's networking module.
11. Which RN versions forward console output to Metro, and how to recognize those lines.

Failure handling: if spike 1, 2 or 3 fails on a fixture, that fixture falls back to the
advanced `startBkb(options)` with a non-static configuration source, documented as such. If
spike 10 fails, native capture is opt-in (section 13).

## 18. Phases, tasks and commits

Proposed task IDs follow BKB-112. Nothing is added to `TODO.md` until the plan is approved.

### Desktop

| Task    | Content                                                                                                                                                  | Acceptance                                                                                                                                            |
| ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| BKB-118 | **First:** repair stale desktop smokes (`context`, `network`, `asset-explorer` still select Metro and Unbound) so later phases are verified by them.     | Every `test:*-desktop` script passes or is documented as removed.                                                                                     |
| BKB-113 | Window size (section 3).                                                                                                                                 | New default and minimum on a 1440×900 and a larger display; clamped on a small display; last size restored; off-screen position recovered.            |
| BKB-114 | Shell: sidebar without Preview, full-height right panel, minimize, "Device preview" switch, persistence, streaming stops while closed, Connect opens it. | Section 5 behavior; no live stream with the panel closed or the feature off; Connect opens and streams on emulator and phone; shortcut tests updated. |
| BKB-115 | Panel content: top bar, Reload and Cmd+R, Inspect toggle, "⋯" menu, inspector-not-active block, notification; automatic binding after Connect.           | Cmd+R reloads with the panel open, closed and off; Native Logs works with the preview switched off; Copy setup copies the snippet.                    |
| BKB-116 | Compact header and command trigger; title bar integration.                                                                                               | 48 px row; labels reachable by `aria-label`; drag region does not swallow clicks; 14 px text minimum.                                                 |
| BKB-117 | Plugins sidebar group with three-state markers and setup page (Re-renders). Needs BKB-122 and BKB-125.                                                   | Green check only from the runtime report; "Setup" only when an app is connected and does not report it; neutral without an app.                       |

### SDK

| Task    | Content                                                                                                                                                 | Acceptance                                                                                                                                                                                     |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| BKB-119 | Spikes of section 17.                                                                                                                                   | Written result per spike; go/no-go for BKB-121 and for native default-on.                                                                                                                      |
| BKB-120 | Rename `@bkb/sdk` to `@bkb/core` everywhere.                                                                                                            | Typecheck, tests, artifact script and the "Copy SDK setup" snippets use the new name.                                                                                                          |
| BKB-121 | `@bkb/core/register`, `@bkb/core/babel`, `bkb.config.json` (default location, override, rename of the old file, `.gitignore` and tracked-file warning). | Setup works on three fixtures; **a real release bundle** (`--dev false` / Gradle release) contains no token or endpoint; Jest run of a fixture unchanged; app bundles without the config file. |
| BKB-125 | Automatic `--reset-cache` for a BKB-run Metro when the Babel configuration or the config file's presence changed; Restart Metro action.                 | Changing `babel.config.js` and pressing Connect picks up the change without a manual reset; Console states why the cache was reset.                                                            |
| BKB-122 | Extract `@bkb/plugin-renders`, enabled through `bkbPlugins`.                                                                                            | Re-renders works only when listed; status marker reflects the runtime report.                                                                                                                  |
| BKB-123 | Component-level Images, AsyncStorage and asset registry without developer code; Console and network duplicate rules.                                    | Each appears in its tab on the Android fixtures with no app code; no duplicated Console lines or Network rows.                                                                                 |
| BKB-124 | Native Android requests and image layer A, built on the existing Java sources, with `test:release-noop`.                                                | The four checks of section 15 pass on the Android fixtures for `release` and `debugOptimized`.                                                                                                 |
| BKB-126 | New SDK README (one-page quick start with the honest step list, "Advanced" for the rest); decision 0007; docs and TODO.                                 | README quick start matches section 10; no internal task IDs in user-facing text.                                                                                                               |

### Order

1. Desktop: BKB-118, BKB-113, BKB-114, BKB-115, BKB-116. One commit each.
2. BKB-119 in parallel from the start. Not committed; only its report is.
3. SDK: BKB-120, BKB-121, BKB-125, BKB-122 with BKB-117, BKB-123, BKB-124, BKB-126.

Commit per phase, English messages, no attribution lines (global instruction).

## 19. Risks

- Preview streaming must stop when the panel closes or the feature is off, and Connect must
  start it again; this ties into the live preview lifecycle.
- Starting scrcpy on Connect pushes the scrcpy server to a physical phone and mirrors its
  screen without a separate prompt (accepted by the owner, D26).
- Shortcut renumbering and tests that navigate to "Preview" need adjusting.
- Title bar drag regions can swallow clicks unless every control is marked `no-drag`.
- A larger minimum window blocks side-by-side layouts on laptop screens (accepted, D4).
- Babel-based injection is not yet proven (spikes 1 to 3), including pnpm resolution and Jest.
- Duplicate network and console entries if the rules of section 13 cannot be implemented.
- Custom Android build types need one Gradle line (section 15).
- Renaming the package and changing the SDK interface touches many tests and docs.
- `bkb.config.json` looks committable and holds a token (D25); mitigated, not removed.
- Real-device checks matter: the emulator and the attached phone for Android. Simulators are
  not part of the verification until iOS is picked up again.

## 20. Verification

Per phase: unit tests, `pnpm lint`, `pnpm typecheck`, `pnpm test:desktop`, the repaired
`test:*-desktop` smokes, `pnpm format:check`.

- UI phases: screenshots at 1280, 1440 and 1760 px, light and dark themes, panel open,
  closed and off; on the emulator and the phone: Connect opens the live preview, touch input,
  Cmd+R and Inspect work.
- SDK phases: the three fixtures on Android through BKB (Build & install, Connect, features
  visible in their tabs); a real release bundle check for token absence; a Jest run on a
  fixture; a bundle without `bkb.config.json`; `test:release-noop` for BKB-124.
- Record results in `TODO.md` with the same level of evidence as BKB-111 and BKB-112, and say
  plainly what was not run.

## 21. Out of scope

- Zustand, react-query and other plugins beyond leaving room in the Plugins section.
- iOS native verification, iOS release no-op check and iOS network capture (deferred).
- Release, notarization and the signed `.dmg` (BKB-058, owner hold).
- Profiling and diagnostic export (excluded by `AGENTS.md`).
- Simulator input through private APIs and ScreenCaptureKit (open owner decisions).
- Adding fixture projects (owner limit: RN 0.70, latest Expo, RN 0.62). Spike 9 uses a
  temporary copy only.

## 22. Documents that change when this is implemented

- `AGENTS.md`: the line "the new Storage inspector is a separate optional integration"
  conflicts with D16 and D23 and must be revised with the owner's approval.
- `DESIGN.md`: header, sidebar groups, device panel, Plugins markers, window size.
- `docs/UX-REDESIGN.md` and a new `docs/decisions/0006-workbench-shell-and-plugins.md`.
- `docs/decisions/0007-core-sdk-and-plugins.md`: `@bkb/core`, plugin packages, Babel-only
  enablement, `bkb.config.json`, the revised coupling rule (D23), the no-op build types (D24).
- `docs/PLAN.md`, `docs/IMPLEMENTATION.md`: the new tasks and their dependencies.
- `docs/DEVELOPMENT-TOOLS.md`: the storage and image library rule, the Images layers.
- `docs/EXPO.md`: `babel.config.js` creation and the Expo Router entry.
- `docs/SAVED-CONTEXT.md`: persisted panel preferences.
- `docs/SDK-LOGGING.md`, `docs/IMAGES.md`, `docs/STORAGE.md`, `docs/NETWORK.md`,
  `docs/RENDERS.md`, `docs/CONNECTIONS.md`, `docs/DISTRIBUTION.md`: setup and package names.
- `packages/sdk/README.md` (later `packages/core`): rewritten around section 10, and an
  immediate note about point 4 of section 9.
- `TODO.md`: tasks BKB-113 through BKB-126 once approved.

## 23. Changes after the critical review of revision 1

| #   | Finding                                                                               | Resolution in this revision                                                   |
| --- | ------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| 1   | The plugin would also run under Jest and change snapshots.                            | Acts only for a Metro development bundle (section 11, spike 1).               |
| 2   | A teammate without `bkb.config.json` could not bundle the app.                        | No injection when the file is missing; one-line message (section 11).         |
| 3   | pnpm's isolated layout hides plugin packages from `@bkb/core`.                        | Absolute paths resolved from the project root (section 11, spike 2).          |
| 4   | Library build types broke RN's `debugOptimized`.                                      | Only `debug` is real; everything else is a stub (D24, section 15).            |
| 5   | JS and native network capture would record the same request twice.                    | Ownership rule and fallback (section 13, spike 10).                           |
| 6   | Console lines would appear twice (Metro output and SDK capture).                      | Hide forwarded client-log lines for captured runtimes (section 13, spike 11). |
| 7   | Today's static configuration import puts the token in release bundles.                | Recorded as an existing issue; real release-bundle check in BKB-121.          |
| 8   | `bkb.config.json` invites committing a token.                                         | Name kept (D25); `.gitignore` and tracked-file warning.                       |
| 9   | Window minimum, the 1100 px rule and the 1100 px screenshots contradicted each other. | Larger minimum clamped to the display; rule and screenshot width updated.     |
| 10  | "Nothing is detected from `package.json`" contradicted third-party detection.         | Detection rules spelled out (section 11).                                     |
| 11  | Switching the preview off would hide binding verification and break Native Logs.      | Automatic binding after Connect; manual verify in Setup (section 5).          |
| 12  | Every plugin would show "Setup" whenever no app is connected.                         | Third, neutral state (section 8).                                             |
| 13  | The Plugins group appeared in BKB-114 but was built in BKB-117.                       | Re-renders stays in Runtime data until BKB-117.                               |
| 14  | "Two touches" understated the real steps, especially for Expo.                        | Honest step list and Expo variations (section 10).                            |
| 15  | An option named `plugins` would be confused with Babel's own key.                     | `bkbPlugins` (A10).                                                           |
| 16  | Automatic live preview on physical phones.                                            | Owner decision: Connect starts it everywhere (D26).                           |
| 17  | Broken smokes were scheduled last.                                                    | BKB-118 first.                                                                |
| 18  | Native Android capture ignored the existing Java sources.                             | BKB-124 builds on them (section 15).                                          |
| 19  | "One release" migration has no meaning before any release.                            | Immediate rename (A6).                                                        |
| 20  | `AGENTS.md`, `docs/PLAN.md`, `docs/IMPLEMENTATION.md`, `docs/EXPO.md` were missing.   | Added to section 22.                                                          |
| 21  | Re-renders' opt-in reason did not hold (the inspector reads the same hook).           | Reason restated as observer cost (section 13).                                |
