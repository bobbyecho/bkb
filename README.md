<p align="center">
  <img src="assets/brand/logo-round.svg" width="128" height="128" alt="BKB logo">
</p>

<h1 align="center">BKB</h1>

<p align="center">
  <strong>One window for every React Native app you work on.</strong><br>
  Switch between projects and devices, and read each app's Console and Network next to a live view of the screen.
</p>

<p align="center">
  <a href="https://github.com/bobbyecho/bkb/releases/latest/download/BKB-arm64.dmg"><img alt="Download BKB for Apple Silicon" src="https://img.shields.io/badge/Download-Apple%20Silicon-171717?style=for-the-badge&logo=apple&logoColor=white"></a>
  <a href="https://github.com/bobbyecho/bkb/releases/latest/download/BKB-x64.dmg"><img alt="Download BKB for Intel Macs" src="https://img.shields.io/badge/Download-Intel%20Mac-171717?style=for-the-badge&logo=apple&logoColor=white"></a>
  <a href="https://github.com/bobbyecho/bkb/releases/latest"><img alt="Latest release and release notes" src="https://img.shields.io/github/v/release/bobbyecho/bkb?style=for-the-badge&label=latest&labelColor=171717&color=525252"></a>
</p>

<h4 align="center">
  <a href="#install">Install</a>
  <span> · </span>
  <a href="#set-up-your-app">Set up your app</a>
  <span> · </span>
  <a href="#work-on-several-apps-at-once">Several apps</a>
  <span> · </span>
  <a href="#what-you-can-see">Tools</a>
  <span> · </span>
  <a href="#what-it-works-with">Compatibility</a>
  <span> · </span>
  <a href="#shortcuts">Shortcuts</a>
  <span> · </span>
  <a href="#questions">Questions</a>
</h4>

<details>
<summary>Which download do I need?</summary>

Open the Apple menu and choose About This Mac. A chip named Apple M1 or later means Apple Silicon. A processor named Intel means Intel. In Terminal, `uname -m` prints `arm64` on Apple Silicon and `x86_64` on Intel.

</details>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/hero-dark.svg">
    <img src="docs/assets/hero-light.svg" width="880" height="540" alt="The BKB window with sample data. It shows the Console and the Network of one app beside its device. The project list opens, a second app on another device is chosen, and its logs, requests and screen replace the first.">
  </picture>
</p>

<p align="center"><em>Switching from one app to another: its logs, requests and device follow. Illustration with sample data.</em></p>

## Install

Open the DMG and drag BKB to Applications. BKB needs macOS 13 or later.

Android work needs `adb` (Android platform-tools). iOS Simulator work needs Xcode. BKB looks in the usual places for both and says in Project › Overview which one it cannot find.

## Set up your app

In your app's folder, run:

```sh
npx @bkbdev/cli init
```

The command installs `@bkbdev/core` as a dev dependency (it asks first), writes `bkb.config.json` (commit it: it holds no secret), adds the Babel plugin, and puts the register import at the top of your entry file. What it cannot do safely, it prints as steps for you to follow. Add `--dry-run` to preview. In a fresh React Native app that prints:

```text
bkb init · orders-app (dry run)
  React Native CLI · npm · ~/orders-app

~ install   Would run: npm install -D @bkbdev/core
~ config    Would write bkb.config.json for orders-app.
~ babel     Would add @bkbdev/core/babel to the plugins in babel.config.js.
~ entry     Would add the @bkbdev/core/register import at the top of index.js.

Files that would change:
  bkb.config.json
  babel.config.js
  index.js

Dry run finished. Nothing was written.
Next: Restart Metro with --reset-cache (Expo: --clear).
```

`bkb init` also asks BKB to add the project, so it appears in BKB as soon as the app is open (now, or the next time you open it). Restart Metro once with `--reset-cache` (`--clear` on Expo), choose a device and press Connect. BKB starts the project's Metro and opens your app on the device, and the Console starts to fill.

#### Updating BKB in your app

```sh
npx @bkbdev/cli@latest update
```

It asks npm for the newest `@bkbdev/core`, and brings `@bkbdev/core` and every `@bkbdev/plugin-*` the app uses to that version in one install (it asks first; `--yes` answers). `--check` only reports, `--dry-run` shows the command, and `--json` prints one object. `bkb init` makes the same offer when the installed `@bkbdev/core` is older than the CLI, because an older SDK cannot read a newer `bkb.config.json`. Restart Metro with `--reset-cache` afterwards.

#### Joining a project that already uses BKB

When the project's `bkb.config.json` is committed, a contributor only registers their copy. In the project folder:

```sh
npx @bkbdev/cli import
```

`register` does the same. It changes nothing in the project: it asks BKB to add the folder. The token that lets the app reach BKB is made by BKB on your machine, so nobody shares one. Two clones of one repository are two projects in BKB, told apart by their folder.

If the file lists `preflight` commands, BKB runs them only after you approve them. A change that arrives with a `git pull` shows a red dot on Config in the Project menu, with a diff and Approve or Reject; your own edits to the file are approved as you make them.

<details>
<summary>Set up by hand</summary>

```sh
npm install -D @bkbdev/core
```

In `babel.config.js`:

```js
plugins: ['@bkbdev/core/babel'],
```

As the first import of your entry file:

```js
import '@bkbdev/core/register';
```

Restart Metro with `--reset-cache`, then add the project in BKB. BKB writes `bkb.config.json` with your native application IDs. Commit that file: it holds no secret. The token that lets the app reach BKB stays in BKB's own data on your machine.

The file describes itself. `$schema` links to its [JSON Schema](https://github.com/bobbyecho/bkb/blob/main/schemas/v2/bkb.config.schema.json), so editors validate and complete it. `version` is the version of the file format, not of BKB. `name` is the project name BKB shows. `android` and `ios` are configured apart: `android.variant` is the Gradle variant BKB builds (`debug` unless you change it, for example `stagingDebug`), and `ios.scheme` and `ios.configuration` (`Debug` by default) are the Xcode ones.

</details>

Release builds carry no BKB configuration and do not connect. The [SDK guide](packages/sdk/README.md) lists what starts by itself and every option.

## Work on several apps at once

Add every project you work on. The project and device selects in the header decide what the Console, Network and the other views show, so moving from one app to another is one click and its logs, requests and device screen follow. Each project gets its own Metro port (BKB picks the first free one from 8081 that no other project holds), so two apps can run side by side, and the logs of one never land in the other.

## What you can see

<details>
<summary>Console: app, Metro and SDK logs in one list</summary>

Logs from your app's JavaScript runtime, from Metro and from your own `getLogger()` calls. Filter by level, source and channel, or search with tokens such as `level:error` and `file:`. Native device logs have their own view, Native Logs.

</details>

<details>
<summary>Network: every request with its method, status and time</summary>

Requests from `fetch` and `XMLHttpRequest`, plus native networking on Android, with method, URL, status and duration. Open one to see its headers and body. Values appear as the app sent them, `Authorization` and `Cookie` included.

On Android, image requests from React Native's `Image`, expo-image, Fresco, Glide, Coil and Picasso show up too. Filter them with `Image`, and open one for its format, size, decoded memory, cache state and timing. BKB shows no image preview. Debug builds only; React Native CLI projects add one Gradle line for library details and Expo SDK 58 needs nothing. See [Image requests in Network](docs/NETWORK-IMAGES.md).

</details>

<details>
<summary>Re-renders: which components rendered, and what changed</summary>

Committed render counts per component and what caused them. List `@bkbdev/plugin-renders` in the Babel options to turn it on:

```js
plugins: [['@bkbdev/core/babel', { bkbPlugins: ['@bkbdev/plugin-renders'] }]],
```

</details>

<details>
<summary>Zustand and React Query: state without extra logging</summary>

Every Zustand store update with the action behind it and the values it moved. The React Query cache as it is now, a timeline, and Refetch and Invalidate buttons that re-run your own `queryFn`. List `@bkbdev/plugin-zustand` or `@bkbdev/plugin-react-query` in `bkbPlugins`, the same way as above. [Details](docs/PLUGINS.md).

</details>

<details>
<summary>SQLite: tables and every statement</summary>

The app's databases with their tables and rows, and a query log of every statement with its parameters, duration and error, both updating as the app writes. List `@bkbdev/plugin-sqlite` in `bkbPlugins`; it finds expo-sqlite, op-sqlite or react-native-sqlite-storage by itself. For another SQLite library, Tables still reads the database files of Android debug builds and the iOS Simulator. [Details](docs/PLUGINS.md).

</details>

<details>
<summary>Storage: read what your app has saved</summary>

A read-only view of AsyncStorage keys and values, and of any storage provider you register. BKB never writes to your storage.

</details>

<details>
<summary>Assets: what is in your bundle, and how big</summary>

The assets your Metro bundle references, with file sizes, previews for images and fonts, filters and duplicate detection.

</details>

<details>
<summary>Device: a live screen you can inspect</summary>

The Android emulator or phone is mirrored live (the iOS Simulator is view-only). Interact sends your taps to the device. Inspect outlines the component under the pointer, and a Command-click opens its source in VS Code, Cursor, Windsurf or a command you choose. Reload refreshes the app.

Added a native library? Rebuild app in the device menu builds and installs the app and restarts Metro with a cleared cache. On iOS it runs `pod install` first, and on an Expo project whose native folder is git-ignored it regenerates that folder.

</details>

## What it works with

| Works with                                      | Not supported        |
| ----------------------------------------------- | -------------------- |
| React Native 0.62 and later                     | Expo Go              |
| Expo development builds: prebuild, CNG and bare | Physical iOS devices |
| Android emulators and phones                    | Windows and Linux    |
| iOS Simulator (view-only mirror)                |                      |

## Shortcuts

| Action                        | Keys                                                   |
| ----------------------------- | ------------------------------------------------------ |
| Connect                       | <kbd>⌘</kbd> <kbd>⇧</kbd> <kbd>R</kbd>                 |
| Reload the app                | <kbd>⌘</kbd> <kbd>R</kbd> (configurable)               |
| Show or hide the device panel | <kbd>⌘</kbd> <kbd>P</kbd>                              |
| Interact or Inspect           | <kbd>⌘</kbd> <kbd>J</kbd> or <kbd>⌘</kbd> <kbd>K</kbd> |
| Show or hide the sidebar      | <kbd>⌘</kbd> <kbd>B</kbd>                              |
| Open a tool                   | <kbd>⌘</kbd> <kbd>1</kbd> to <kbd>⌘</kbd> <kbd>9</kbd> |

## Questions

<details>
<summary>Does it work with Expo Go?</summary>

No. BKB needs a development build of your own app. Build one with `npx expo run:android` or `npx expo run:ios`, or with EAS.

</details>

<details>
<summary>Do release builds contain BKB?</summary>

No. The Babel plugin acts only for a Metro development bundle. A release bundle gets an empty module with no configuration and no token, and the Android network library ships an empty stub outside debug builds.

</details>

<details>
<summary>Does anything leave my machine?</summary>

BKB has no server. A local agent listens on `127.0.0.1` and your app connects to it. LAN pairing exists for devices that cannot reach your Mac's loopback address. You start it yourself and it uses plain `ws://`, so use it on a network you trust.

</details>

<details>
<summary>Why does Connect restart Metro?</summary>

Connect starts your project's own Metro with a cleared cache (`--reset-cache`, or `--clear` on Expo), so a Babel change never leaves you debugging old code. A Metro you started yourself is attached as it is, and its cache stays as it was.

</details>

<details>
<summary>The app will not connect</summary>

Check that the Babel plugin and the register import are in place (`npx @bkbdev/cli init` prints what is missing), restart Metro once with `--reset-cache`, and make sure `app.id` in `bkb.config.json` is your app's native application ID. For a new native library, use Rebuild app in the device menu.

</details>

<details>
<summary>BKB cannot find adb or Xcode</summary>

Project › Overview shows a Tools row with the path it found, or the fix. Install the Android platform-tools or set `ANDROID_HOME`, and install Xcode for the iOS Simulator.

</details>

<details>
<summary>What does BKB keep?</summary>

Logs, requests and the other captured history stay in memory, are bounded, and are gone when you quit. BKB saves your project list, window layout and preferences. Values are shown as your app sent them, with no redaction, so treat a shared screen like a shared app.

</details>

Found a bug, or missing something? [Open an issue](https://github.com/bobbyecho/bkb/issues) with your BKB version, macOS version, React Native or Expo version, and what the Console shows.

## Build from source

You need Node 22.17.0 and pnpm 10.27.0 (see `.nvmrc`).

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Read the [engineering standards](docs/ENGINEERING.md) and [DESIGN.md](DESIGN.md) before you change code.

## License

[MIT](LICENSE). The bundled scrcpy server (Apache-2.0) and Geist fonts (SIL Open Font License) keep their own licenses, listed in [NOTICE.md](NOTICE.md).
