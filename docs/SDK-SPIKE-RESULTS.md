# SDK spike results (BKB-119)

Date: 2026-11-23. Part of `docs/WORKBENCH-AND-SDK-PLAN.md` section 17. The experiments
ran against the fixtures' own bundlers with a throw-away Babel plugin that rewrites a
stand-in `@bkb/spike-register` module in `node_modules`, using a temporary
`bkb.config.json`, entry file and `babel.config.js` edit. Every temporary file was removed
afterwards and no fixture change was kept.

## Verified

| Spike                                                                  | RN 0.62 (Metro 0.58, Node 14)                                | Expo 58 (RN 0.88, `export:embed`)                                    |
| ---------------------------------------------------------------------- | ------------------------------------------------------------ | -------------------------------------------------------------------- |
| Caller Babel receives                                                  | `{name:'metro', platform}`; no dev flag                      | `{name:'metro', bundler:'metro', isDev, engine, …}`; `isDev` present |
| Environment in a dev bundle                                            | `NODE_ENV` and `BABEL_ENV` are `development`                 | `development`                                                        |
| Environment in `--dev false`                                           | `production` (the RN CLI sets it)                            | `production`, `isDev: false`                                         |
| Project Babel config reaches a `node_modules` module                   | yes                                                          | yes                                                                  |
| `require` of the config file by absolute path                          | bundled; an edit is picked up without a cache reset          | bundled; an edit is picked up without a cache reset                  |
| Plugin list changed in `babel.config.js`                               | **not** picked up without `--reset-cache`; picked up with it | picked up without a reset                                            |
| Release bundle                                                         | no token, no plugin code                                     | no token, no plugin code                                             |
| Plugin resolved from the project root (`require.resolve` with `paths`) | worked (stand-in packages in the fixture's `node_modules`)   | worked                                                               |

Also verified:

- Without `bkb.config.json` the plugin injects `config: null` and the bundle still builds.
  When the file appears later, the cached module stays stale until a cache reset
  (RN 0.62 run). This is the behavior section 11 of the plan describes.
- Under Jest (`caller.name === 'babel-jest'`, `NODE_ENV=test`) the plugin emits an empty
  module and changes nothing else.
- A Babel plugin must call `api.caller` and `api.env` at initialization, not inside a
  visitor ("Cannot change caching after evaluation has completed"), and `api.caller`
  callbacks must return primitives.

## Consequences for the design

1. **Dev detection.** Use `caller.name === 'metro'` together with `caller.isDev` when it is
   a boolean, otherwise `api.env() === 'development'`. Checking only for `production`
   would have activated the plugin under Jest.
2. **Cache reset.** Required on RN CLI projects when the plugin list changes or the config
   file first appears; BKB's automatic `--reset-cache` (BKB-125) covers a BKB-run Metro.
   Expo picks up list changes by itself.
3. **Go for BKB-121.** The `require`-of-config design, dev-only behavior, release safety
   and Jest safety all held on both fixtures tested.

## Not yet run (carried into the tasks that need them)

- RN 0.70: not bundled here because the owner's own Metro and pairing use that fixture;
  its transformer passes `{name:'metro', bundler:'metro', platform}` (read from
  `metro-react-native-babel-transformer`), so the 0.62 rule applies. Run it with
  BKB-121's acceptance checks.
- Spike 4 (AsyncStorage and `expo-image` detection), 5 (asset registry import path),
  6 (inspector wrapper composition), 7 (console and network overhead): first step of
  BKB-123.
- Spike 8 (Android library build types, autolinking of `devDependencies`, OkHttp and
  Fresco), 10 (recognizing networking-module requests): first step of BKB-124.
- Spike 9 (Expo Router entry) and 11 (console lines forwarded to Metro): first step of
  BKB-121 and BKB-123.
