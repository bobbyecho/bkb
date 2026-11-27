# Element inspector

> Live inspector (BKB-105/106): on Android emulators and phones and on Apple Simulators, Inspect mode in the dock outlines
> the component under the pointer with no capture step. A live session validates
> ownership and reads the content origin and root geometry once; each hover then calls
> only the renderer hit test (latest wins, one in flight; about 10-90 ms measured on the
> RN 0.70 fixture). A click runs the full validated selection described below, and the
> configured gesture opens source. The hierarchy is a vertical ancestry list with host
> views dimmed and per-node source; props show as key/value rows; "Search logs for <file>"
> opens Console with a `file:` search and "Re-renders" opens that tool. The capture-frame
> flow below remains for `BKB_LIVE_PREVIEW=0`.

BKB-037 adds inspect mode inside Preview. It selects a native React Native view
from a captured device image, displays its component hierarchy and bounded props,
and reports development source metadata when available. BKB-038 adds source navigation
using the configured editor and mouse/keyboard bindings.

## Development setup

Use an app-specific React Native or Expo development build with the optional SDK
inspector. Register it before the first `createLogger` call for that app identity,
including loggers created by imported application modules. Logger configuration
still uses first-initialization semantics; a later call does not replace its provider.
An entry-point setup module imported before the application is one workable pattern:

```ts
import * as ReactNative from 'react-native';
import { createLogger } from '@bkbdev/core';
import { createReactNativeInspector } from '@bkbdev/core/inspector';

let applicationRoot: unknown;
const inspector = createReactNativeInspector({
  root: () => applicationRoot,
  native: () => ReactNative,
});

export const logger = createLogger({ inspector });

export const setInspectorRoot = (view: unknown): void => {
  applicationRoot = view;
};
```

Attach `setInspectorRoot` to a mounted native root View's `ref` and set
`collapsable={false}`. Preserve any application ref when composing the callback.
React clears callback refs on unmount. If the integration itself is removed, call
`inspector.dispose()` and disconnect the owning logger. Recreate the integration
with the replacement runtime. Do not dispose an application-wide provider from a
short-lived screen.

The native callback supplies the application's React Native module without loading
it from the generic logging entry point or depending on a dynamic-require shim in
Metro. Disabled/production initialization does not read the root/native callbacks,
load React Native through this integration, start timers or open transport. The
application's own React Native imports and upstream development code remain separate.
The generic log/channel/table/span API is unchanged.

For reliable application JSX locations, optionally compose the development metadata
plugin with the project's existing Babel preset:

```js
plugins: [[require.resolve('@bkbdev/core/inspector/babel'), { root: __dirname }]];
```

Keep the existing RN/Expo preset. The plugin adds `__bkbSource` with project-relative
file, one-based line and column for JSX opening elements in development only. It
excludes dependencies and outside-root files, and preserves existing metadata.
It describes JSX usage rather than a component function's definition. Library UI (a modal,
a bottom sheet) has no metadata of its own; when React Native returns the fiber of the nearest
component (`closestInstance`, React Native 0.79 and later), the inspector opens the nearest
project element up its owner chain, which is where the library component is used. Shared monorepo
JSX can opt into additional absolute `sourceRoots`; see [acceptance and setup](INSPECTOR-ACCEPTANCE.md). Production Babel
exclusion does not prove zero bytes in a release binary.

## Optional iOS orientation pod

For automatic Simulator inspection orientation, add the pod to the application's
existing iOS target and rebuild the development app:

```ruby
pod 'BKBInspector', :path => '../node_modules/@bkbdev/core/inspector', :configurations => ['Debug']
```

Keep the existing React Native/Expo Podfile setup. Adjust the relative SDK path for
monorepos and the configuration list for custom development configurations. Run
`pod install`, then rebuild; Fast Refresh cannot add native code to an installed app.
The pod is distributed through the local SDK path, without a public Specs repository.
Its `.invalid` source metadata is an explicit local-development placeholder.

For Expo prebuild/CNG, append `@bkbdev/core/inspector/expo` to the existing `plugins`
array in the app config and rebuild the app-specific development client. The optional
plugin composes Expo's Podfile mod, resolves the installed SDK path and adds the pod
once. It preserves existing Expo/native setup and does not alter Android. Removing
the plugin and regenerating native output removes the generated integration; bare
projects can remove the manual pod and run `pod install`. Expo Go stays unsupported.
The Expo 58 Podfile transformation is checked; an Expo iOS binary is not verified.

The module reads UIKit interface orientation on the main queue from the foreground
application's active scene, with a legacy application fallback when no scene is
available. Ambiguous orientations and inactive apps report unavailable. It adds no
sensor listener, timer or second SDK connection. Its implementation is compiled only
under `DEBUG`, and the example Podfile limits linking to Debug configurations. The
compiler check verifies release exclusion; this does not claim a release-binary size.

`simctl screenshot` returns a fixed portrait framebuffer. Inspect mode rotates those
PNG pixels using the measured native orientation before exposing the frame and its
coordinates. The macOS image tool runs outside Electron's main thread, with a four-
second timeout, cancellation, bounded input/output and private temporary files removed
in `finally`. Orientation is measured before and after capture/normalization and again
before source navigation. Without the pod, legacy portrait inspection remains
available; fixed-framebuffer landscape capture requests installation instead of
returning an unusable frame. Ordinary periodic Preview still shows the raw framebuffer.
Use matching desktop/SDK versions; the new desktop accepts old geometry replies
without orientation, while older desktops may reject the added optional field.

## Desktop workflow

1. Choose one registered project, connected runtime and device in Preview.
2. Verify the device/process binding, then choose **Inspect element**. Normal
   periodic capture stops when inspect mode takes ownership.
3. Choose **Capture inspection frame**, then click a point in the application image.
   Enter or Space on the image inspects its center as a keyboard alternative.
4. Read the renderer-reported owner hierarchy and native view props. Some legacy
   wrapper boundaries omit earlier owners; composite entries can show a native
   descendant's props and source. Choose another
   hierarchy entry to request its current props and source metadata at that point.
5. Middle-click the image to inspect and open that component in the configured editor.
   Alternatively select a component and use **Open in editor**, or use the configured
   keyboard shortcut while the image or component details have focus. On the image,
   the keyboard route uses the last selected point, or the center before a selection.
   The same source gesture on a hierarchy entry opens that ancestor's source.
6. Change Source navigation settings to remap the mouse/keyboard bindings and global
   editor. The selected project's editor override takes precedence. These preferences
   are shared with Console source navigation; reopen inspect mode after changing them.
7. Capture again after scrolling, navigation or content updates. Exit inspect mode
   to return to the stopped Preview controls.

A captured inspection frame expires after 15 seconds. Its selection actions disable
and the desktop requests a new capture. Details are read live, not from a retained
Fiber snapshot; equal root dimensions do not prove all visual content is unchanged.
Missing or unauthorized source disables **Open in editor** with an explanation.
Opening source re-inspects the point and selected hierarchy index. It checks current
runtime/process ownership, frame lifetime, geometry, source metadata and file content
before executing the latest editor preference. A changed selection, file, workspace
registration or source-root symlink requires a new capture/selection.

The renderer receives an opaque source handle rather than permission to supply an
arbitrary editor path. Files must resolve inside the canonical workspace or its
declared monorepo source root, with valid one-based line/column and bounded text size.
Another registered sibling project's files are rejected. The shared editor runner
passes argument arrays without a shell. Missing executables and command failures
appear in the inspector. This validates development metadata, not component identity
across arbitrary content changes: same-named components can replace one another.
Do not treat the short-lived frame as a frozen application snapshot.

## Native adapters and coordinates

The optional provider reads the existing development renderer hook. Paper/Fabric
adapters exposing `getInspectorDataForViewAtPoint` use that callback; the RN 0.62
legacy route uses `UIManager.findSubviewIn` and the renderer's
`getInspectorDataForViewTag`. Unsupported or ambiguous renderer configurations fail
rather than guessing a component. Operations execute on a normal RN timer turn and
are bounded by native callback timeouts. No CDP evaluation, Fiber export, profiling
hook or duration recording is added. The current implementation forwards no input;
decision 0004 allows input forwarding to the bound device for the live inspector.

Root position, size, screen dimensions, pixel ratio and active AppState are read
from the paired app. Android also observes the selected app's `android:id/content`
accessibility bounds using device-scoped UI Automator. A uniquely named temporary
XML file under `/data/local/tmp` is read and removed in `finally`; it is not a
history/export feature. The `/dev/tty` command's success message is not treated as
an XML hierarchy. Missing or ambiguous foreground app bounds are errors. Simulator
uses the app's full-screen coordinate space with measured root offsets; multi-window,
physical devices and additional OS/layout configurations require their own evidence.

The desktop maps image-relative coordinates through the actual PNG dimensions,
observed Android content origin, density and measured root offset. Before selection,
it compares current screen/root geometry and content origin with the capture; after
selection it checks geometry and process identity again. The returned native view
must contain the selected point. These checks reject changed geometry but cannot
detect every content change within unchanged geometry. Image pointer coordinates use the actual rendered image bounds, including desktop
zoom and reflow. A geometry change invalidates an old frame; fresh landscape mapping
and platform coverage are recorded in compatibility/inspector-editor-verification.json.
Full-screen modals with explicit active-root registration, virtualized lists and shared
workspace source have [BKB-039 evidence](INSPECTOR-ACCEPTANCE.md). Other insets, sheets
and portal implementations need separate evidence.

## Contracts and limits

`LoggerConfig.inspector` accepts an `InspectorProvider` with a stable instance ID,
enabled flag, asynchronous `measure`/`inspect` callbacks and `dispose`. Commands and
replies travel over that logger's authenticated socket, scoped to the exact runtime,
provider and verified device binding. Replacement/disconnect invalidates pending
requests; one request per provider and two agent requests total may be pending.

The provider retains no Fiber tree or native handles in replies. Hierarchies have at
most 40 entries; props inspect at most 30 own fields before the existing bounded
serializer. Children/internal source props are excluded, accessors are not called,
functions become markers, and known credential keys are redacted. Values can truncate
or be unavailable. Reply budgets use the existing diagnostic transport limits; an
oversized result produces a bounded error instead of truncating arbitrary JSON.

Native callbacks time out after three seconds, provider requests after four and agent
requests after five. Duplicate request IDs are bounded/deduplicated in the provider.
The built-in provider also reports optional opaque `rootId` geometry, using weak
root-object keys. Old frames reject a changed root even when its dimensions match.
The callback must return the active native root, including modal surfaces.

Frames and props are temporary in-memory views. Leaving the panel, changing ownership,
renderer navigation/crash, hiding/minimizing or closing the window releases capture
ownership and invalidates frame handles. No state editing or diagnostic export is added.

## Reproduction

After building and installing the packed SDK into the existing fixtures:

```sh
BKB_ANDROID_SERIAL=emulator-5554 pnpm test:element-inspector
BKB_ANDROID_SERIAL=emulator-5554 BKB_PREVIEW_FIXTURE=rn-070 pnpm test:element-inspector
BKB_ANDROID_SERIAL=emulator-5554 BKB_PREVIEW_FIXTURE=rn-062 pnpm test:element-inspector
BKB_IOS_UDID=<booted-udid> pnpm test:element-inspector ios
BKB_ANDROID_SERIAL=emulator-5554 BKB_PREVIEW_FIXTURE=rn-070 pnpm test:inspector-editor
BKB_IOS_UDID=<booted-udid> pnpm test:inspector-editor ios
BKB_ANDROID_SERIAL=emulator-5554 BKB_PREVIEW_FIXTURE=rn-070 BKB_INSPECTOR_ROTATION_ONLY=1 pnpm test:inspector-editor
BKB_IOS_UDID=<booted-udid> BKB_INSPECTOR_ROTATION_ONLY=1 pnpm test:inspector-editor ios
```

The editor check runs an actual Node command recorder with file/line/column arguments;
it does not open an installed editor GUI. It covers default middle-click, the visible
action, keyboard at 200% zoom, remapped Alt-click and project/global preference priority.
The RN 0.70 Android route also checks stale portrait rejection and fresh landscape input.
Use `BKB_INSPECTOR_ROTATION_ONLY=1` with RN 0.70 to run orientation acceptance
without repeating the previously verified editor-gesture matrix. The check waits
for native selection to finish before rotating and for portrait restoration before
continuing. Android UI Automator restores the rotation state from its connection,
so rotating during an inspection can otherwise undo the test’s orientation change.
Simulator orientation checks cover both landscape directions. The old frame is
rejected even when left/right dimensions are identical; each fresh normalized frame
opens the target JSX location. See the compatibility record for exact native coverage.

Only one probe may own a fixture/device at a time. The checks temporarily compose
the integration into the fixture entry/root, then restore App/index/Babel/pairing
inputs, native debug-host preferences and ADB reverse mappings. RN 0.70 uses owned
Metro port 18088 to preserve an existing server on 8088. Evidence is written under
`.bkb-local/evidence/preview`; these test files do not add product recording/export.

The selected three RN/Expo fixtures do not verify every intermediate RN minor.
Physical Android, physical iOS, Expo Go, every renderer/OS combination and unsupported
private renderer changes are not implied by the successful cases.
