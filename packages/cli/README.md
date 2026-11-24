# @bkb/cli

Sets up a React Native or Expo project for BKB. Runs on Node 14 and later.

```sh
npx @bkb/cli init            # in your app folder
npx @bkb/cli init --dry-run  # show what would change, write nothing
```

`bkb init` is safe to run again; each step changes nothing when it is already done.

1. Checks the folder has a `react-native` dependency, and detects Expo and the package manager.
2. Installs `@bkb/core` when it is missing (it asks first; `--yes` skips the question; without
   a terminal it prints the command instead).
3. Writes `bkb.config.json` (new project ID and token, the detected native application ID, the
   first free Metro port from 8081 that no other BKB project holds) and adds it to `.gitignore`.
   An existing file keeps its values and only gets missing fields filled; `--force` makes a new
   project ID and token.
4. Adds `'@bkb/core/babel'` to the Babel `plugins` with a text splice, so the file keeps its
   formatting. Supports `babel.config.js|cjs|mjs|json`, `.babelrc`, `.babelrc.js` and the
   `package.json` `babel` key. A Babel config that is too dynamic is not edited; the command
   prints the line to add.
5. Makes `import '@bkb/core/register'` the first statement of the app's entry. When the app
   starts from a package (`expo-router/entry`, `expo/AppEntry`) it creates an `index.js`
   wrapper and points `main` at it, after asking. It never guesses when `index.js` exists but
   is not the entry, or when Android and iOS name different entry modules.

Then restart Metro with `--reset-cache` (Expo: `--clear`).

## Options

| Option      | Effect                                                                     |
| ----------- | -------------------------------------------------------------------------- |
| `--yes`     | Answer yes to questions (install, entry wrapper)                           |
| `--dry-run` | Report every change without writing                                        |
| `--force`   | Regenerate `bkb.config.json`                                               |
| `--json`    | Print one JSON object (`ok`, `steps`, `changedFiles`); never asks anything |

Exit codes: 0 done, 1 a step failed or the input was invalid, 2 usage error.

The desktop app's saved project list is read, never written, to avoid Metro ports that other
projects hold. Set `BKB_DATA_DIR` when the desktop app uses a custom data folder.
