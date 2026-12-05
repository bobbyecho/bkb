# Expo support plan

Status: SDK 58 Android development-client attach, SDK delivery, runtime console,
reload identity, and a repeated-prebuild check have passed. Historical/native iOS
workflows and full coverage remain unverified. See [S2 findings](S2-FEASIBILITY.md). Apply the [main plan](PLAN.md),
[TypeScript rules](TYPESCRIPT.md), and [native integration rules](NATIVE.md).

Development currently uses only the latest pinned Expo fixture alongside RN 0.70
and RN 0.62, as requested by the owner. Historical Expo fixture projects are deferred;
keep their inventory rows unverified rather than adding more fixtures automatically.

Expo Go is explicitly outside BKB's supported scope. Do not implement Go-specific
adapters, fallback capture, shared-host attribution, or compatibility fixtures.

## 1. Supported version range and workflows

Expo is a first-class mobile project type alongside React Native Community CLI.
Target every stable Expo SDK release whose supported RN version falls within BKB's
RN 0.62-through-current-0.8x range. Expo SDK 38 used RN 0.62.2 and is the historical
starting point to investigate. Build a version manifest rather than treating an
oldest/latest fixture pair as evidence for the entire range.
[Historical Expo/RN mapping](https://github.com/expo/fyi/blob/main/react-native-releases.md).

Record the Expo package/SDK version, installed RN/React versions, CLI generation,
engine, architecture, platform, application binary version, workflow, and build mode.
Validate the combination against the appropriate release documentation; do not
infer all of these from the Expo version alone. Canary/beta releases remain
experimental until explicitly verified.

| Workflow                                        | Planned support                                                                                            |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Development build with expo-dev-client          | Primary path for app-specific native integration and full available debugger capabilities                  |
| Prebuild / Continuous Native Generation         | Reproducible optional native integration through version-compatible configuration                          |
| Bare RN project using Expo modules              | Combine Community CLI/native discovery with detected Expo capabilities                                     |
| Historical app-specific native/ejected projects | Generation-specific adapters and preserved toolchains where an independent native application can be built |
| EAS-built development binary                    | Attach locally once installed, paired, and connected to the correct server                                 |

Development clients and config plugins did not exist in their current form across
the entire historical range. Do not require those mechanisms on an SDK that lacks
them. Native feature enablement follows the workflow actually available for that SDK.
Historical managed projects qualify only through a compatible app-specific native
build; SDK version coverage does not imply support for every historical workflow.

## 2. Capability expectations

All profiling is excluded from active delivery. Assets, read-only Storage
and Re-renders follow [the replacement plan](DEVELOPMENT-TOOLS.md). Existing
profiling evidence is historical; no profiler gate applies to Expo acceptance.

This is a target matrix. Each entry still requires fixture verification.

| Capability                                     | App-specific development build / bare Expo                                                   |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Custom JS SDK logs                             | Generic JS-only SDK; BKB native modules remain optional                                      |
| JS console / Expo CLI output                   | Runtime capture or SDK fallback; separate CLI output and verified app binding                |
| React component inspection / editor navigation | Matching backend/source metadata and optional native helpers                                 |
| fetch/XHR network capture                      | JS/runtime capture plus optional compatible native interceptors                              |
| Expo-specific networking                       | Separate coverage verification per API/SDK                                                   |
| Native logs                                    | Verified app/device/process identity; no process-memory sampling                             |
| Assets / bundle size                           | Validated Expo bundle/source-map/Atlas artifacts and included asset variants                 |
| Image requests                                 | Shown in Network; expo-image uses Glide and needs the planned native instrumentation         |
| Storage / keys and values                      | Explicit read-only AsyncStorage/project-defined providers in the app-specific runtime        |
| Re-renders                                     | Versioned React observer, supported before/after values, counts and opt-in on-device overlay |
| Additional BKB native modules                  | Optional integration followed by a native rebuild                                            |

Use an app-specific development binary. Changing native dependencies requires
rebuilding that binary; custom SDK logs still do not require a BKB native module.
[Development builds](https://docs.expo.dev/develop/development-builds/introduction/).

Inspector, image, storage and render-diagnostic availability depends on the actual
runtime and optional integration, not merely whether Expo starts successfully.
Preserve the device's JS execution environment and normal Babel/Metro configuration.
[Expo debugging tools](https://docs.expo.dev/debugging/tools/).

## 3. Project discovery and connection lifecycle

- Detect Expo dependencies, app configuration files, dev-client presence, and native
  directories. Missing android/ios folders are normal for a generated-native workflow.
- Decide the run engine (Expo CLI or React Native CLI) automatically; there is no config
  key for it. The `expo` package alone does not decide it, because bare React Native apps
  install it for Expo modules. `detectRunEngine` (`packages/agent/src/run-engine.ts`) picks
  the React Native CLI without the `expo` package, and also when `android/` has a manifest
  whose launcher intent (`MAIN` + `LAUNCHER`) is only on `<activity-alias>` entries (dynamic
  app icons), because Expo CLI starts the app through an `<activity>` and fails with "missing
  a runnable activity element". It picks Expo without `android/` and `ios/` folders (CNG) and
  for any other project with the package, including an unreadable manifest. One result drives
  the build, Metro and launch commands; it is re-detected when a saved project loads.
- Read static metadata without executing arbitrary app.config.js/app.config.ts code.
  If evaluated configuration is needed, use an explicit trusted tooling operation
  and retain only required non-secret metadata.
- Support attaching to an externally started Expo CLI or, later, launching the
  project's compatible CLI. Never require the latest CLI for a historical SDK.
- Register every server with its workspace and actual endpoint. Do not hard-code
  8081 or infer ownership from an `exp://` URL, slug, or display name alone.
- Detect a development-client launcher versus a loaded application runtime.
  The launcher is not automatically the app target.
- If discovery identifies Expo Go, show an unsupported-workflow state with guidance
  to use an app-specific development build. Do not attach runtime capture or inspection tools.
- Use the actual installed bundle/application identifier for native process binding.
  Verify the development variant rather than assuming the production identifier. The
  project's `bkb.config.json` names it per platform (`android.id`, `ios.id`) with the build
  variant (`android.variant`, default `debug`; `ios.scheme`, `ios.configuration`, default
  `Debug`). `expo run:android` receives `--variant` and `--app-id`, and `expo run:ios`
  `--scheme` and `--configuration`, only when the file differs from the tools' own defaults
  (an older Expo CLI may not know the flag). When Expo reports `No development build (ID)`,
  BKB says which ID it looked for and points to Project › Config.
- A project may list `preflight` commands (and `env`) in `bkb.config.json`: BKB runs them,
  in the project folder, once per project session before a build or a Metro start, and only
  after the owner approved those exact commands. Saving them in Project › Config approves them,
  and so does an edit made in the working tree while git HEAD has not moved. Commands that
  arrive with the history (a pull, a checkout) or in a freshly cloned project wait: Config shows
  a red dot, the diff of the file and Approve or Reject, and the action stops until then. Reject
  keeps using the last approved copy of the file. A bkb.config.json that is not valid stops build,
  run, Metro and preflight with the line of the error. Output goes to Console.
- Associate SDK handshakes, runtime endpoints, Metro instances, and JS reloads using
  verified connection identities/nonces. Refresh bindings when the development client
  loads a different runtime or changes its development server.
- Preserve independent connections when two Expo projects use different servers or
  when Expo and Community CLI projects run side by side. Reuse the Project/Metro/
  Device/App selectors defined in the main plan.
- Localhost, LAN, and tunnel development URLs need distinct connectivity checks.
  An Expo tunnel to Metro does not automatically forward BKB's SDK WebSocket traffic.
  Use separately configured/pairable BKB connectivity, and explain unreachable endpoints.
- EAS building is not required for local attach. Cloud build credentials and remote
  build orchestration are not part of the initial debugger connection scope.

These are BKB routing requirements. Expo CLI behavior and options must be checked
against the pinned CLI generation.
[Expo CLI reference](https://docs.expo.dev/more/expo-cli/).

## 4. SDK setup, Metro, Babel, and native configuration

- Install the actual packed BKB SDK into Expo fixtures. Keep the JS core free of
  mandatory native dependencies and use the same custom logging API across workflows.
- Document initialization in the application's entry path, including Expo Router
  projects, without replacing the user's router or registering another app root.
- Preserve Expo's Metro/Babel defaults and compose optional source-metadata support
  with the project's existing configuration. Do not replace presets or assume a
  Community CLI Metro config is appropriate for Expo.
- Preserve existing source-map, transformer, and SDK-specific configuration. Test
  source navigation through aliases, shared workspace packages, and Router files.
- Introduce a BKB config plugin only when optional native integration needs it.
  Plugin changes must be deterministic, repeatable, development-scoped where possible,
  and reversible. Repeated prebuild must not duplicate configuration.
- Do not patch generated native projects as the only CNG integration path. Bare
  projects can receive documented explicit native setup appropriate to their toolchain.
- State clearly when a native rebuild is required. Fast Refresh cannot add native
  code missing from the installed binary.
- Configuration plugins are platform setup tooling; they do not add the deferred
  Redux, SQLite, or AsyncStorage logging adapters.

Config plugins customize generated native projects. Their introduction and APIs
must match the SDK generation under test.
[Config plugin introduction](https://docs.expo.dev/config-plugins/introduction/).

**Android image library support needs no config plugin and no edit of the generated project.**
`@bkbdev/core` has an `expo-module.config.json` whose `android.gradlePlugins` entry makes
Expo's autolinking include `android/bkb-network-gradle-plugin` and apply it to the app, the way
`expo-dev-launcher` ships its own OkHttp transform, so the debug-only bytecode instrumentation
([NETWORK.md](NETWORK.md), "Image libraries and the Gradle plugin") works in prebuild (CNG),
bare Expo and a development build, and survives `expo prebuild --clean`. `android.name:
"bkbdev_core"` is required: without it Expo includes the library's folder as `:bkbdev-core` while
React Native includes it as `:bkbdev_core` and the build fails on duplicate resources.
`android.gradlePath: "android"` is required too: without it Expo's autolinking treats the package
as an Expo module and drops its React Native package from the generated `PackageList`, so the
native module never registers (`NativeModules.BKBNetwork` is null) and no native event reaches
JavaScript. A development client built before that setting needs a rebuild. Verified
on Expo SDK 58 (RN 0.88.1, Gradle 9.4.1, AGP 9.2.1); whether SDKs before 58 read `gradlePlugins`
is unverified, and on those the React Native CLI route (one `apply from` line) applies. The BKB
transform and `expo-dev-launcher`'s coexist because BKB emits its call before it forwards a
method's first instruction. `expo-image` does not need the plugin to be seen (its Glide module
shares React Native's OkHttp client); the plugin lets the Glide adapter see its builder. On
the Expo 58 fixture a phone run showed the `expo-image` request with its image facts joined to
the Glide adapter's load ([NETWORK-IMAGES.md](NETWORK-IMAGES.md)).

## 5. Monorepos and fixture isolation

- Discover the application root separately from the repository/workspace root.
  Two Expo applications in one repository are separate BKB projects when configured so.
- Preserve Expo's version-appropriate monorepo resolution. Modern Expo Metro setup
  and historical manual configuration cannot be treated as interchangeable.
- Verify npm, Yarn, and pnpm project layouts as advertised; do not require users to
  change package managers or adopt BKB's own repository structure.
- Keep historical fixtures outside the modern root workspace install. Pin their
  dependencies, lockfiles, native toolchains, and compatible CLI independently.
  Avoid forced hoisting or workspace symlinks that conceal published-SDK problems.
- Test duplicate dependency resolution and actual packed-package installation.
  BKB must not introduce a second React/RN runtime into the target application.

[Expo monorepo guidance](https://docs.expo.dev/guides/monorepos/).

## 6. Verification and release gates

- Inventory every stable Expo SDK in the target range and its supported RN pairing.
  Pin exact patches and record the evidence used for the pairing.
- Use only the approved latest-pinned Expo fixture alongside RN 0.70 and RN 0.62.
  Extend scenarios inside those projects; do not add historical Expo fixture projects.
  Keep other SDK/workflow/platform combinations unverified until evidence exists.
- Preserve current app-specific development-build/prebuild behavior. Other build,
  Router and monorepo combinations retain explicit coverage gaps without new fixtures.
- Verify native helper installation/rebuild, repeated prebuild, and disabled production
  behavior. Run baseline SDK logs in an app-specific build without any BKB native module.
- Exercise one Expo project on two devices, two Expo projects concurrently, and an
  Expo/Community CLI combination. Change a development client's server/runtime and
  confirm that old logs and diagnostic events retain their original identities.
- Test fetch/XHR plus relevant Expo-specific network APIs. Report body/capture gaps
  instead of claiming complete coverage based on one networking implementation.
- Verify bundle artifact identity, read-only storage,
  re-render causes/values/counts and actual on-device overlays under the replacement plan.
- Test debugger client conflicts, Fast Refresh, reconnect, launcher transitions,
  source maps, pairing failure, and device disconnection.
- Verify unsupported-workflow handling for Expo Go; this is an exclusion check,
  not a Go compatibility fixture or a partial support path.
- Preserve a verification gap when a required historical application binary or
  native toolchain cannot be obtained. Do not substitute another workflow to claim a pass.
  [Older SDK limitations](https://github.com/expo/fyi/blob/main/outdated-sdk-versions.md).
- Publish results by Expo SDK, RN patch, workflow/client, client binary version,
  platform, engine, architecture, feature, and verification date, using verified,
  limited, experimental, or unsupported status with reasons.

Milestone 0 includes an Expo development build in addition to Community CLI
fixtures. Later milestones must meet Expo-specific acceptance gates for the features
they deliver. Re-estimate historical fixture work after this inventory; the main
plan's effort ranges remain provisional.
