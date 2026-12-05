# 0007: `@bkb/core`, plugin packages and the Babel-based setup

Status: owner-approved on 2026-11-23 (part B of `docs/WORKBENCH-AND-SDK-PLAN.md`).
BKB-120 through BKB-125 are implemented (BKB-123 without the asset registry).
Revised by [decision 0011](0011-network-images-replace-images-tab.md): the Images connection,
expo-image detection and the `images` option are gone (items 5 to 7).

## Context

Connecting an app meant importing the configuration file, calling `createLogger` and then
wiring each feature by hand. `createLogger` returns the first logger created for an app, so
import order silently decided whether the inspector worked, and a static import of the
configuration put the token into release bundles.

## Decision

1. The package is `@bkb/core` (the directory stays `packages/sdk`). Plugins are separate
   packages named `@bkb/plugin-*`; `@bkb/plugin-renders` exists, others are ideas only.
2. Setup is two touches: the Babel plugin `@bkb/core/babel` in `babel.config.js` and
   `import '@bkb/core/register'` as the first import of the entry file.
3. The Babel plugin acts only for a Metro development bundle (`caller.name === 'metro'` with
   `caller.isDev`, else `NODE_ENV === 'development'`). Release builds, Jest and other tools
   get an empty module, no configuration and no token. It `require`s the configuration file by
   absolute path (so Metro tracks it) and resolves react-native, plugin packages, AsyncStorage
   and expo-image from the project root, which works with isolated layouts such as pnpm.
4. The configuration file is `bkb.config.json`, holding pairing data only. BKB renames an
   existing `bkb.local.json`, adds the file to `.gitignore` and warns when git tracks it.
   Feature switches are Babel options, never entries in that file.
5. BKB plugins are enabled only by listing their full package names in the `bkbPlugins` option.
   Nothing is detected from `package.json` for BKB plugins. Third-party libraries used by
   built-in features (AsyncStorage, expo-image) are detected by the Babel plugin by resolving
   them from the project root; the core SDK never imports them. This revises the earlier rule
   that the logging SDK must not be coupled to storage or image libraries.
6. In development `register` starts the logger, the element inspector, Reload, console capture
   and JS network capture, opens Storage and Images connections when their libraries are
   installed, and loads the listed plugins. Each can be switched off with a Babel option.
7. The desktop reads a plugin's status only from what the running app reports; the Plugins
   sidebar group shows a check, "Setup" or nothing. Provider connections (Storage, Images) are
   not offered as apps, and their tools use them without an app choice.
8. For a Metro it runs, BKB clears the transform cache on its first start and whenever the
   fingerprint of the Babel configuration or the presence of `bkb.config.json` changed, and
   Setup offers Restart Metro.
9. Console hides Metro's copies of the app's console calls while the SDK's console capture
   reports for the project.

## Consequences

- Enabling a plugin is two steps (install, list it) plus a Metro restart with a cleared cache;
  BKB does the clearing for its own Metro.
- The observer implementation of Re-renders stays in `@bkb/core/renders`; the plugin package
  registers it. Moving it was judged not worth duplicating shared helpers.
- Native Android requests (BKB-124): the package ships an autolinked Android library whose
  real code exists only in the `debug` build type; every other build type compiles an empty
  stub (`pnpm test:release-noop` proves it on the Android fixtures). Requests the networking
  module made (tagged with an `Integer` id) stay with the JavaScript hook.
- The asset registry registers itself through a separate `<app> Assets` connection. iOS native work is deferred.
- Spike results: `docs/SDK-SPIKE-RESULTS.md`. Evidence of the two-touch setup on the fixtures:
  `pnpm test:core-setup`.
