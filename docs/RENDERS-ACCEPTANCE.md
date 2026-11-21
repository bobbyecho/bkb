# Re-renders acceptance

BKB-083 closes S10 for the three owner-approved Android fixture combinations.
This is scoped acceptance, not verification of every RN minor, operating system or
physical device. S11 retains the active-feature hardening and release gates.

The checks drive the actual Electron workbench, paired SDK socket, verified Android
device/process binding and application-native overlay. Application actions supply
independent expected values, invocation counts and keyed-list identities. Native
view measurements and screenshots validate boxes independently of the SDK's geometry
calculation. The fixture entries, pairing files, debug host, reverse mappings,
rotation and animation settings are restored; owned applications, Metro servers and
Electron instances are closed. Existing unrelated Metro processes are preserved.

## Verified combinations

| Fixture  | RN / React / engine                     | External store                       | Context  | Strict invocation delta per committed hook update | Rotation                                            |
| -------- | --------------------------------------- | ------------------------------------ | -------- | ------------------------------------------------- | --------------------------------------------------- |
| rn-062   | 0.62.3 / 16.11.0 / JSC                  | Explicit state/subscription fallback | Unknown  | 1                                                 | Native landscape, invalidation and remeasurement    |
| rn-070   | 0.70.15 / 18.1.0 / Hermes               | useSyncExternalStore                 | Observed | 1                                                 | Native landscape, invalidation and remeasurement    |
| expo-058 | 0.88.1 / 19.3.0 / Hermes / Expo 58.0.26 | useSyncExternalStore                 | Observed | 2                                                 | Fixture is portrait-locked; configuration preserved |

Every controlled hook action above produces one committed update. Two batched state
increments produce a single committed update with a value transition from 1 to 3.
The React 16 fallback does not establish availability of React 18's external-store
hook on legacy React. React 17 retains its separate representative Node reconciler
proof; no additional RN projects or version matrix were introduced.

## Scenarios

- Prop, hook and class-state changes retain expected before/after scalars. Different
  object references with equal visible previews carry the reference-only label.
- A rendered parent with complete child fields produces possible parent influence;
  opaque hooks and unavailable legacy context stay Unknown. No cause is guessed.
- Memo and PureComponent bailouts preserve their independent invocation counters and
  produce no false committed updates. Strict Mode invocations do not inflate counts.
- External-store updates produce one committed update and the expected hook preview.
  Keyed list reordering preserves component identity and memo bailouts; removal and
  re-addition create a new instance with one mount and zero re-renders.
- The desktop ranks actual native instance counts descending and displays the
  selected native commit's before/after values. Source metadata opens the correct
  existing fixture file/line/column through a configured test editor.
- The on-device outline matches a partially clipped native descendant. A native tap
  reaches the accessible button through the overlay. Offscreen and nonvisual
  components still report committed work while producing no misleading box.
- Forwarded native scrolling clears old geometry. A later update measures the new
  location. Layout changes and supported rotation similarly invalidate/remeasure.
- Desktop highlight controls work after actual device binding. Flash expires and a
  real Android accessibility-setting change switches to non-flashing outlines.
  Legacy Android reads the stored string `0.0`; the probe preserves and restores the
  original representation rather than assuming integer `0` is equivalent.
- Selecting a mismatched device filter or another registered fixture workspace stops
  the previous live native target and clears its boxes. This uses one Android
  emulator; it is not a claim of verification across two physical devices.
- SDK Refresh reloads the application into a new runtime. The replacement starts
  idle with no inherited baseline. Commands addressed to the old runtime fail, and
  the new capture starts its committed count at one.
- Unmount events identify removed instances. Disposal restores the original DevTools
  commit/unmount callbacks, clears native boxes and prevents subsequent observer
  events while the application's own state updates continue.

The pre-existing observer and overlay tests retain immutable/redacted snapshots,
bounded/coalesced updates, stale measurement rejection and instrumentation-subtree
exclusion. BKB-083 does not add a second hook or a profiler connection. No profiling,
diagnostic export, persistent history or predefined custom-log adapter is added.

## Reproduce and inspect evidence

After building, run one fixture at a time on an explicitly selected Android device:

```sh
BKB_ANDROID_SERIAL=emulator-5554 pnpm test:renders-native rn-070 --acceptance
BKB_ANDROID_SERIAL=emulator-5554 pnpm test:renders-native expo-058 --acceptance
BKB_ANDROID_SERIAL=emulator-5554 pnpm test:renders-native rn-062 --acceptance
```

The existing fixture APKs and installed packed SDK must be prepared first. The RN
0.70 probe uses port 18088 to preserve an existing developer Metro on 8088. Each run
creates temporary scenario modules in its existing fixture and removes them afterward.
No extra fixture project or native dependency is installed by this command.

Each result records exact versions, SDK checksum, scenarios, old/new runtime identity,
configuration restoration and device-setting restoration. `steps.json` captures
bounded controlled inputs/results; native clipping/scroll/landscape screenshots and
an Electron native-value screenshot are retained beside the result. The configured
editor is a test script, so verification does not open a developer's editor window.
The machine-readable index is
[render-observer-verification.json](../compatibility/render-observer-verification.json).
Failed setup/probe runs are not compatibility evidence.

## Remaining limits

Native iOS, physical devices and untested RN minors remain unverified. Expo's pinned
portrait lock is not landscape evidence. Arbitrary transforms, sibling occlusion,
separate modal/portal windows, interrupted concurrent work, real virtualized-cell
recycling, multi-device concurrency and long-session/load behavior remain gaps.
The list proof covers keyed reorder/removal/remount, not every virtualization library.
Scrolling requires the documented application invalidation callback; there is no
global native scroll interceptor. The support target remains the continuous RN
0.62-through-current range, with capabilities limited to recorded evidence.
