# Android inspector feasibility

The S2 harness now selects a native element from an Electron captured-frame preview
and opens its JSX location in VS Code. This is a development fixture probe, separate
from the desktop application's eventual inspector panel.

## Observed configurations

| Fixture                                          | Renderer | Source route                                        | Editor target             |
| ------------------------------------------------ | -------- | --------------------------------------------------- | ------------------------- |
| RN 0.70.15 / React 18.1.0 / Hermes               | Paper    | Opt-in JSX metadata                                 | `InspectorTarget.js:10:7` |
| Expo 58.0.26 / RN 0.88.1 / React 19.3.0 / Hermes | Fabric   | Opt-in JSX metadata, preserving `babel-preset-expo` | `InspectorTarget.js:7:7`  |

Both ran on the selected Android 16/API 36 arm64 emulator at pixel ratio 3 in
portrait. Native hit-testing returned the `InspectorTarget` hierarchy and the
target text's measured bounds. The Electron route exercised middle-click, then a
saved Alt+left-click replacement, a saved Alt+Shift+P keyboard alternative, and
the visible Open in editor action. An unmatched middle-click and wheel rotation
did not execute an editor command. Each configuration completed four VS Code CLI calls.

An additional targeted VS Code accessibility read and screenshot confirmed the
Expo fixture's file and **Ln 7, Col 7** after navigation. Cursor and Windsurf have
configurable presets but have not been executed on this machine.

## Why development metadata is necessary

The inspected Paper renderer exposed a hierarchy but no usable `source` values
with this automatic JSX runtime configuration. Fabric returned a component stack,
but the fixture's own `InspectorTarget` frame was `<anonymous>`. A stack alone
could not identify the target's source reliably. No guessed line was substituted.

`scripts/probes/source-metadata.cjs` adds `__bkbSource` to project JSX opening
elements only when Babel's environment is `development`. Its contract is:

```ts
interface DevelopmentJsxSource {
  file: string; // Project-relative path, with forward slashes.
  line: number; // One-based JSX opening-element line.
  column: number; // One-based JSX opening-element column.
}
```

This identifies JSX usage, not a component function's definition. The inspector
copies only bounded hierarchy names, test IDs, source metadata, frame, and stack;
it does not serialize Fiber objects, native handles, functions, or arbitrary props.

The optional plugin is composed with each fixture's preset. Expo retains
`babel-preset-expo`, its entry point, Metro defaults, and CNG workflow. The preset
is an explicit pinned development dependency. This follows the
[Expo 58 Babel configuration](https://docs.expo.dev/versions/v58.0.0/config/babel/).
The generic custom-log SDK has no new RN or native dependency. This prototype
plugin/helper is not a published consumer integration.

`pnpm test:inspector-babel` exercises both installed Babel pipelines and verifies
that this metadata is absent in production and excluded from dependency source.
It does not establish that all upstream development instrumentation is absent
from a release binary. Release-artifact inspection remains a separate gate.

## Command, coordinates, and editor ownership

The probe starts its own Metro, accepts one debugger runtime, and matches the
fixture's SDK mount nonce before invoking its development-only helper. A new
runtime receives a different nonce after reload. Paper calls must run on a normal
RN timer turn; directly evaluating a native UI operation through the debugger
could leave the operation waiting for a bridge batch. The legacy bridge queue is
flushed after dispatch. These private integration points stay inside the probe.

The input point comes from the observed target's accessibility bounds in screen
pixels. The mapper subtracts the observed Android content origin, divides by pixel
ratio, and subtracts the measured root origin. Paper's content begins below system
bars in this fixture; Expo's edge-to-edge content begins at zero. Neither inset is
hard-coded. Electron maps pointer coordinates through the actual image content
dimensions, accounting for its border and scale.

The probe rejects another runtime's nonce, points outside the root, changed root/
screen geometry, and captures older than 60 seconds. It checks that native bounds
contain the selected point and that the returned JSX location names the expected
opening element. These guards do not detect every content/layout change within an
unchanged root. The fixture is static while inspecting; production needs frame,
layout, process, and runtime generation ownership.

The shared main-process source launcher canonicalizes the registered project root
and source file, rejects sibling-prefix and symlink escapes, and checks a regular
text file plus valid line/column. Presets or custom argument arrays are passed to
`execFile` with `shell: false`; placeholder substitution is a single pass. A saved
editor preference alone never executes a command. Tests include paths containing
spaces, shell syntax and placeholder-like text, missing files, binary files, stale
locations, and a real custom CLI argument recorder.

The harness uses a sandboxed Electron renderer with no Node access, a local CSP,
and a test-only Playwright binding tied to its main frame. Production IPC has not
been added. Its startup uses an explicit absolute data-directory environment
variable because Playwright inserts debugger flags into Electron's positional
arguments. Startup errors exit the owned process instead of showing an error dialog.

## Reproduce

Follow [fixture setup](../fixtures/README.md), build BKB, and use a built APK with
an explicit selected device. Do not run interactive probes concurrently on one device.

```sh
pnpm build
pnpm test:inspector-babel
BKB_ANDROID_SERIAL=<serial> BKB_FIXTURE_NODE=<absolute-node-16-path> pnpm test:inspector rn-070
BKB_ANDROID_SERIAL=<serial> BKB_FIXTURE_NODE=<absolute-node-22-path> pnpm test:inspector expo-058
```

The harness really invokes the selected editor CLI. It uses private preferences
inside that run's evidence directory and does not overwrite desktop preferences.
The normal `test:native` command does not launch the preview/editor. Native cleanup
restores fixture configuration, stops owned processes, and removes owned reverse
ports. Stop the Orca emulator helper after testing and leave the emulator booted.

Artifacts include `inspector.json`, `inspector-tree.json`, `inspector-frame.png`,
`inspector-electron.png`, and the normal native result. Result metadata includes
checksums for fixture/helper/Babel/preview inputs and the bundled shared tools.
Promote successful results using `scripts/record-probe.mjs` as described in the
[S2 report](S2-FEASIBILITY.md). Raw evidence stays under `.bkb-local/evidence`.

## Remaining boundaries

This proves the Android captured-frame middle-click feasibility gate. It does not
deliver continuous capture, rotation, scrolling/modals/virtualized-list behavior,
production project/device binding, arbitrary source maps, or the main inspector
panel. The full RN minor range remains a support target. RN 0.62/JSC still needs a
verified command transport; this Hermes/CDP path cannot be assumed to cover it.
Matching React DevTools frontend/backend integration and iOS remain open.
