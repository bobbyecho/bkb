# BKB

A desktop debugging workspace for React Native and Expo development builds. It shows
your app's Console, Network, Re-renders, Storage, Images and Assets next to a live view
of the device, and jumps from a selected element to its source in your editor.

BKB runs on your machine and talks to your app over a local connection. Nothing is sent
to a server, and everything BKB shows is held in memory and cleared when you quit.

## Install the app

Download the `.dmg` for your Mac from the
[Releases page](https://github.com/bobbyecho/bkb/releases): `arm64` for Apple Silicon,
`x64` for Intel. Open it and drag BKB to Applications.

- macOS 13 or later, for now. Windows and Linux are not supported.
- Android needs `adb` (Android platform-tools). iOS needs Xcode for the Simulator.
  BKB finds both in the usual locations and says in Setup when one is missing.
- Physical iOS devices are not supported.

## Set up your app

In your React Native or Expo app folder:

```sh
npx @bkbdev/cli init
```

The command installs `@bkbdev/core` as a devDependency, writes `bkb.config.json` (keep it
out of version control; the command adds it to `.gitignore`), adds the Babel plugin and the
`import '@bkbdev/core/register'` line to your entry file, and explains anything it could not
do for you. Then restart Metro with `--reset-cache` (Expo: `--clear`).

Open BKB, add the project folder, press **Connect**, and the app opens on your device.
Release builds carry no BKB configuration and do not connect. The [SDK
guide](packages/sdk/README.md) lists what starts by itself and every option.

Supported: React Native 0.62 and later, and Expo development builds (prebuild, CNG and
bare). Expo Go cannot load native modules, so it is not supported. The version range is a
target, and only the fixtures in [compatibility](compatibility/README.md) are verified.

## What it does

- **Console:** JS runtime logs, Metro output and your own SDK logs in one list; native logs
  are separate.
- **Network:** requests and responses from `fetch`, XHR and Android native networking.
- **Re-renders:** committed render counts and what changed, with a native overlay.
- **Storage:** read-only AsyncStorage and custom providers.
- **Images and Assets:** image loads, and what your Metro bundle references with sizes.
- **Plugins:** Zustand and React Query (`@bkbdev/plugin-zustand`,
  `@bkbdev/plugin-react-query`). See [PLUGINS.md](docs/PLUGINS.md).
- **Device panel:** a live Android or iOS Simulator screen, element inspection with jump to
  source (VS Code, Cursor, Windsurf or a custom editor), Reload, and **Rebuild app** for after
  you add a native library.

Values from your app are shown as they are. BKB does not redact them, so treat a screen
share of BKB like a screen share of your app.

## Develop BKB

Use Node 22.17.0 and pnpm 10.27.0, as pinned in `.nvmrc` and `package.json`.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

`pnpm dev` builds once, then keeps running: UI edits appear without a reload, and edits to
the main process, preload or agent restart Electron. `pnpm start` launches an existing
build. `pnpm check` runs formatting, lint and boundary checks, type checking, the unit
tests and the build. Follow [the engineering standards](docs/ENGINEERING.md), and read
[DESIGN.md](DESIGN.md) before changing the UI.

- `apps/desktop`: Electron main, sandboxed preload, and the React renderer.
- `packages/agent`: the local agent process: projects, devices, Metro and the event store.
- `packages/protocol`: validated messages shared by the app and the SDK.
- `packages/sdk`: `@bkbdev/core`, the SDK and Babel plugin.
- `packages/cli`: `@bkbdev/cli`, the `bkb init` command.
- `packages/plugins`: the Renders, Zustand and React Query plugins.
- `fixtures`: isolated React Native and Expo apps used for native verification.

Engineering status and evidence: [docs/STATUS.md](docs/STATUS.md) and [TODO.md](TODO.md).
How a release is made: [docs/RELEASE.md](docs/RELEASE.md).

## License

[MIT](LICENSE). The bundled scrcpy server (Apache-2.0) and fonts keep their own licenses.
