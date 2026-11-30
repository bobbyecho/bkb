# Inspector acceptance

BKB-039 verifies renderer-reported hierarchy, native view props and source navigation
across the three approved fixtures. BKB-038 retains gesture, editor preference,
zoom and orientation evidence. No additional React Native project was introduced.

Inspect is supported on Hermes only ([decision 0010](decisions/0010-inspect-on-hermes-only.md)).
The RN 0.62.3 JSC row records the 2026-11-20 acceptance run and is history: BKB no longer
offers Inspect there.

| Fixture                            | Native target      | Verified scenarios                                                                                                                                                                 |
| ---------------------------------- | ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Expo 58 / RN 0.88.1, Hermes/Fabric | Android emulator   | Nested/wrapped hierarchy, ancestor native props/source, row 30 after FlatList scroll, shared workspace source, editor overrides, modal root, unavailable-root recovery, disconnect |
| RN 0.70.15, Hermes/Paper           | iOS 18.5 Simulator | Same scenarios with the existing Simulator build                                                                                                                                   |
| RN 0.62.3, JSC/Paper               | Android emulator   | Historical, JSC: same scenarios; wrapper ancestry has the limitation below                                                                                                         |

## Reported data

The built-in RN inspector reports native view props. Selecting a composite entry
can return its first native descendant's props and JSX source. BKB labels these
values **Native view props**. They are bounded, read-only and redacted; getters are
not executed. Some legacy development style objects therefore show `[unavailable]`.
This does not promise the composite component's own props or function definition.

On RN 0.62, the renderer's owner hierarchy can stop at a memo/forwardRef boundary.
The lower-bound check verifies a plain nested ancestor and the wrapped leaf
separately. Both open the correct source; BKB preserves the shorter reported
hierarchy rather than adding inferred owners. The modern checks verify nested and
wrapped names together. Their source snapshots record the actual scenario layout.

## Root ownership and modals

`createReactNativeInspector` assigns an opaque `rootId` to each native root object
using weak keys. Main-process geometry checks compare this ID as well as bounds and
orientation. Replacing a root invalidates old frames even if both roots have the
same dimensions. Native handles and Fiber objects are not exported. Missing roots
and roots replaced during asynchronous measurement fail with bounded errors.

The integration's `root()` callback must return the currently active native View.
For a native Modal or portal with its own surface, return its mounted View ref and
restore the main ref when it closes. Use `collapsable={false}` on registered roots.
Return null when no root is ready, including transitions where inspection should
pause. Capture after the transition completes. The SDK does not discover every
portal automatically. The verified modal is full-screen with explicit active-root
registration; sheets, multi-window and third-party portals retain separate gaps.

## Shared workspace source

Keep the Babel plugin's `root` at the application root. Declare additional absolute
source directories when shared JSX lives elsewhere in the monorepo:

```js
plugins: [
  [
    require.resolve('@bkbdev/core/inspector/babel'),
    {
      root: __dirname,
      sourceRoots: [require('path').resolve(__dirname, '../../packages/ui/src')],
    },
  ],
];
```

At most 16 additional paths are accepted. The metadata keeps file hints relative
to the application, including `../` segments for shared code. Dependencies,
unlisted directories and production transforms remain excluded. Preserve the
project's existing Metro/Babel defaults and version-appropriate monorepo resolution;
shared code must resolve React from the application to avoid duplicate runtimes.

This option authorizes metadata generation, not file opening. The desktop still
requires canonical files inside the app or its declared workspace ancestor and
rejects another registered sibling project's files. Native acceptance opens an
actual shared JSX file outside the app root through the selected app's global
editor; project overrides are checked on app-local sources.

## Reproduction and limits

```sh
BKB_ANDROID_SERIAL=emulator-5554 pnpm test:inspector-acceptance
BKB_IOS_UDID=<booted-udid> pnpm test:inspector-acceptance ios
BKB_ANDROID_SERIAL=emulator-5554 BKB_PREVIEW_FIXTURE=rn-062 pnpm test:inspector-acceptance
```

Run one probe per fixture/device at a time. The harness temporarily composes its
scenario into the approved fixture, preserves Metro defaults, and restores app,
entry, Babel, Metro, pairing, debug-host and reverse-port configuration. Temporary
scenario/shared modules are removed. The pre-existing Metro on 8088 stays running.
Evidence contains source snapshots, screenshots, recorder arguments and restored
input hashes; these are test artifacts, not a product export feature.

The checks open a real recorder CLI and verify file/line/column. They do not open
installed editor GUIs. They verify fresh captures after scrolling, not a frozen
component tree or detection of every content change within unchanged geometry.
Physical devices, Expo Go, every intermediate RN minor, every monorepo layout and
additional portal/sheet implementations are not implied. See
`compatibility/inspector-acceptance-verification.json` for the exact evidence.
