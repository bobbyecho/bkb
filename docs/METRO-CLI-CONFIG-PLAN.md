# Handoff brief: slimmer bkb.config.json, `bkb init` CLI, Metro page

The owner groomed and approved this plan on 2026-11-25. You own the implementation.

## BKB-146: slimmer bkb.config.json

Today `packages/agent/src/pairing-file.ts` writes:
`{ enabled, projectId, connection: { endpoint, token }, app: { id, name }, metro: { port } }`.

Target shape:

```json
{
  "projectId": "8d2f…",
  "token": "a91c…",
  "app": { "id": "com.example.app", "name": "example" },
  "metro": { "port": 8082 }
}
```

- `enabled`: remove from the file, the `BkbConfig` type and the placeholder logic
  (`PLACEHOLDER_PROJECT`, `existing.enabled === false` ownership). The code option `enabled`
  beside `config` (`ConnectionOptions`) stays.
- `connection.endpoint`: removed from the default file. The desktop SDK listener
  (`packages/agent/src/local-listener.ts`, `sdk-server.ts`) uses a fixed default port **8347**
  (outside Metro 8081-8120, React DevTools 8097, Expo 19000-19002). Existing installs with a
  saved random port move to 8347 on the next start when it is free. The SDK derives
  `ws://127.0.0.1:8347` when the file has no endpoint. `connection.endpoint` stays an optional
  override, written by the desktop only when the listener is not on the default port, and used
  by LAN setup.
- Token: keep, flattened to top-level `token`. Whoever writes the file first (CLI or desktop)
  generates it; the desktop adopts `projectId` and `token` from an existing valid file when
  adding a project (extend `configuredProjectId` in `packages/agent/src/projects.ts`) and keeps
  the file's token when rewriting.
- `app.name`: KEEP (owner decision: developers may prefer their own naming).
- `metro.port`: keep (desktop-only consumer).
- @bkb/core is unpublished, so no backward compatibility in the SDK. The desktop rewrites old
  files on Connect (precedent: `migrateLegacyFile`). Update SDK types, `snapshotConfig`
  validation, `resolveConnection`, Babel plugin, desktop writer/reader, SetupChecklist copy,
  LAN setup, fixtures' files, `packages/sdk/README.md`, docs mentioning the old keys.

## BKB-147: `@bkb/cli` with `bkb init`

- New package `packages/cli`, name `@bkb/cli`, bin `bkb` (`npx @bkb/cli init`).
- **Must run on Node 14** (RN 0.62 fixture uses Node 14 and npm 6): no `util.parseArgs`, no
  `fetch`, no `node:` specifier assumptions that break on 14, CJS output. Verify on Node 14.
- Reuse agent logic by bundling (detect app ID, `chooseMetroPort`, gitignore, config writer);
  do not duplicate it and do not publish `@bkb/agent`. If the shared code needs Node 18 APIs,
  split it so the CLI path stays Node 14 compatible.
- Structure for later agent use: `bkb <command>`, `--json` output, `--yes`, `--dry-run`.
  Only `init` is in scope now.
- Steps of `bkb init` (idempotent):
  1. Validate a `react-native` dependency (same rule as `inspectProject`); detect Expo and
     package manager (owner of detection today: `apps/desktop/src/renderer/package-manager.ts`;
     move it to a shared place if reused, do not copy).
  2. If `@bkb/core` is missing, print the install command for the package manager, or run it
     after confirmation (`--yes` skips the question).
  3. Write `bkb.config.json` (BKB-146 shape): new projectId and token, detected `app.id`,
     `app.name` from package.json, `metro.port` = first free port from 8081 not reserved by
     another BKB project on this machine. Read the desktop's saved project list from its app
     data **read-only** (never write the desktop's files) and each project's `metro.port`; if
     the app data is missing, only scan listening ports. Add the file to `.gitignore`.
     An existing valid file is not overwritten: fill missing fields; `--force` regenerates.
  4. Babel plugin: insert `'@bkb/core/babel'` into `plugins` using AST positions and a text
     splice (no reformatting). Support babel.config.js, .babelrc, babel.config.json and the
     package.json `babel` key. Expo without a Babel config: create babel.config.js with
     `babel-preset-expo`, only after `require.resolve('babel-preset-expo', { paths: [root] })`
     succeeds (pnpm may not hoist it); otherwise print instructions. Too dynamic: no edit,
     print manual instructions.
  5. `import '@bkb/core/register'` as the first statement of the entry:
     - package.json `main` is a file in the project: prepend the import (`require` for CJS).
     - `main` is a package (`expo-router/entry`, `node_modules/expo/AppEntry.js`): create an
       `index.js` wrapper `import '@bkb/core/register'; import '<original main>';` and point
       `main` at it. Ask first (changes package.json) unless `--yes`.
     - No `main` and no `index.*` (Expo falls back to `expo/AppEntry`): create the same
       wrapper `index.js`.
     - RN CLI with a non-default main module: read `getJSMainModuleName` (MainApplication) and
       `bundleRoot` (AppDelegate); unclear means manual instructions.
     - `index.js` exists but is not the entry: stop with instructions, never guess.
     - Import already present: no duplicate; present but not first: warn.
  6. Print the changed files and: "Restart Metro with --reset-cache (Expo: --clear)."
- Verify in the three fixtures (on copies or with git restore afterwards), including dry-run.

## BKB-148: Metro page

- Sidebar label **Metro**; bottom group becomes `Setup · Metro · Preferences`
  (`settingsDestinations` in `apps/desktop/src/renderer/WorkspaceChrome.tsx`, `View` union).
  Machine-wide view (all projects). The "Metro" disclosure in Setup (`MetroSection.tsx`,
  including the Attach Metro form and build output attach) moves here; the Setup checklist's
  Metro row links to it ("Manage Metro").
- Rows, merged by loopback port:
  1. Metros BKB started (`store.metroProcesses`)
  2. Saved endpoints per project (`project.metroEndpoints`)
  3. Ports reserved by `metro.port` in each project's bkb.config.json
  4. Metros listening on 8081-8120 that BKB does not know (owner wants these stoppable too),
     project root from the `x-react-native-project-root` header of `/status`.
- Layout: PanelHeader "Metro" with subtitle "Metro servers on this Mac that BKB started,
  attached or reserved a port for." and actions Scan ports, Attach Metro. DataTable grouped
  "Running" / "Not running"; columns Port (Geist Mono, first), Project ("This project" marker
  for the selected one; root path for unknown), Status in words (Started by BKB, Started outside
  BKB, Not added to BKB, Starting, Port reserved, Saved endpoint, Error), Apps connected, row
  actions. Row selection opens the InspectionPane detail: endpoint URL with Copy, project root,
  PID and command, Node version for BKB-started, reservation, connected apps, Attach/Detach
  build output, Open in Console (Metro source filter).
- Actions: Restart (BKB-started only, existing `restart`), Stop, Forget (existing semantics),
  Reconnect, Use another port (moves `metro.port` via `chooseMetroPort`).
- Stop: BKB-started uses `MetroProcessService.stop`. Others: confirmation dialog naming port,
  PID and command ("Stop the Metro on port 8082? It was started outside BKB (pid 4312). Apps
  loaded from it lose Fast Refresh until it starts again." / Stop Metro / Cancel). SIGTERM
  first; if the port still answers after 5 s, the button becomes Force stop (SIGKILL).
- Kill safety: only a PID that listens on that port per `lsof` AND whose port answers `/status`
  with `packager-status:running`. A non-Metro occupant shows its name and PID, no Stop.
  EPERM gets a human message. macOS only (lsof).
- States: empty ("No Metro is running or saved. Connect starts the project's Metro." + Attach
  Metro), scanning ("Scanning ports 8081 to 8120…"), errors as one sentence with raw output in
  a disclosure. Scan on open, after each action and on Scan ports; no continuous polling.
  BKB-started status stays live through the snapshot. Keyboard reachable, focus returns after
  the dialog.
- Command palette: "Open Metro", "Stop Metro on port N".
- Plumbing: protocol `metroServers` in the snapshot (port, endpoint, workspaceId?,
  projectRoot?, origin bkb|external|unregistered, status, pid?, command?, reservedBy);
  agent modules for scan/merge and stop; commands `stopMetro(port, { force })`,
  `moveMetroPort(workspaceId)`; main/preload IPC; unit tests (merge, refusing non-Metro kill),
  and one real-app check with a fixture Metro.
