# Re-renders observer and device overlay

BKB-079 through BKB-083 implement and verify the development SDK observer,
authenticated command/event path, opt-in on-device overlay and desktop Re-renders
workbench in the three approved Android fixtures. See [native acceptance](RENDERS-ACCEPTANCE.md)
for scenario evidence and remaining limits. Registering
an observer does not enable tracking or draw anything on the device.

## SDK setup

Add the plugin package and list it in the Babel plugin options; the registration code
already in your entry (`import '@bkb/core/register'`) does the rest:

```js
// babel.config.js
['@bkb/core/babel', { bkbPlugins: ['@bkb/plugin-renders'] }];
```

BKB shows Re-renders under Plugins with a check once the running app reports the
observer, or a "Setup" label with these steps when it does not. Release builds never
load the plugin. Restart Metro after changing the list (BKB's Restart Metro button
clears the cache).

### Explicit setup (advanced)

For hosts without the Babel plugin, create the observer yourself:

```ts
import { createLogger } from '@bkb/core';
import { createRenderObserver } from '@bkb/core/renders';

const renders = createRenderObserver({ enabled: __DEV__ });
const logger = createLogger({ ...configuration, renders });

// When the debug session or owning development module ends:
logger.disconnect();
renders.dispose();
```

Use the application's existing paired logger. The optional entry adds no React or
native dependency and opens no debugger socket. It reads the development renderer's
existing DevTools hook only when tracking starts, preserves original callbacks and
restores only wrappers it still owns. A missing/locked hook or unsupported renderer
returns an explicit unavailable state. Production and disabled installation do not
read the target. No React profiler hooks, recording methods, render durations,
CPU/heap sampling or commit-duration fields are used.

`createRenderObserver({ enabled, target?, includeNames? })` returns a `RenderProvider`:

- `instanceId`, `enabled`: provider identity and development availability.
- `start(baselineId)`: begin observation and seed current mounted roots without
  claiming their existing mounts happened during capture.
- `stop()`: restore owned callbacks, release snapshots and stop delivery.
- `reset(baselineId)`: establish a fresh snapshot/count generation. Instance IDs
  are regenerated, so IDs from the old baseline must not be merged into the new one.
- `subscribe(callback)`: receive typed events; the returned function unsubscribes.
- `dispose()`: stop tracking and release all subscribers. A disposed provider cannot
  be restarted.

`target` supports isolated test/framework hosts. `includeNames` is an optional bounded
name allowlist; omission observes supported composite components. Instrumentation
names reserved for the BKB overlay exclude their entire subtrees. The observer calls no
component render functions, state dispatchers, reducers or context getters.

## Runtime-scoped controls

The paired SDK hello registers the observer with the local agent. The existing
SDK WebSocket carries start/reset/stop/highlight requests and acknowledgements; ordinary SDK
events carry observer output on the reserved `bkb.renders` channel. This works
independently of CDP, including the approved legacy JSC fixture.

The agent command is:

```json
{
  "type": "renders",
  "action": {
    "workspaceId": "selected-workspace",
    "targetId": "selected-runtime-target",
    "runtimeInstanceId": "current-runtime-instance",
    "operation": "start",
    "baselineId": "new-baseline-id"
  }
}
```

Operations are `start`, `reset`, `stop` and `highlight`; start/reset require a baseline ID.
`highlight` requires `{mode: "off" | "outline" | "flash", holdMs: 350..2000, intensity: 0.25..1}`
in its `highlight` field, and leaves the current baseline unchanged.
The agent validates the exact live project, target, runtime, provider and current
socket ownership. Only one command may be pending per peer; stale scopes, replaced
connections, duplicate SDK request IDs and missing acknowledgements are rejected.
The snapshot's optional `renders` sessions report idle/tracking/unavailable state
and the backend names. Connection capabilities identify the registered observer
as limited functionality. An installed overlay reports its settings, effective mode,
reduced-motion state and host readiness on highlight acknowledgements. These are
command-time snapshots, not a live device-accessibility feed. The desktop workbench is available.
Socket loss stops observation; a new connection does not silently resume tracking.

## Optional on-device highlights

The highlight overlay is not part of the automatic setup; it needs the explicit host below.

Install one controller per observer and one overlay host in the selected native root:

```tsx
import React from 'react';
import { View, UIManager, AccessibilityInfo, Dimensions, AppState } from 'react-native';
import { createRenderObserver, createRenderOverlay } from '@bkb/core/renders';
import { createRenderOverlayHost } from '@bkb/core/renders/react';

const renders = createRenderObserver({ enabled: __DEV__ });
const overlay = createRenderOverlay({
  enabled: __DEV__,
  observer: renders,
  measure: (tag, receive) => UIManager.measureInWindow(tag, receive),
});
const RenderOverlayHost = createRenderOverlayHost(View, overlay, {
  AccessibilityInfo,
  Dimensions,
  AppState,
});

function AppRoot() {
  return (
    <View style={{ flex: 1 }} onLayout={() => overlay.invalidate()}>
      <Application />
      <RenderOverlayHost />
    </View>
  );
}
```

Pass `renders` to the existing paired logger. Keep the host last in a positioned,
untransformed root covering the application content. A highlight command enables
drawing after tracking starts; default mode is `off`. The SDK also exposes
`overlay.configure({mode, holdMs, intensity})` for development integration controls.
The pure renders entry imports neither React nor React Native. Only `/renders/react`
imports React; the application supplies native View and lifecycle/measurement APIs.
Both modern subscription removal and legacy RN 0.62 removal APIs are supported.
Production and disabled overlays subscribe to nothing and render no host.

The host and its boxes use `pointerEvents="none"`, exclude accessibility focus and
remain outside the observer's entire instrumentation subtree. White guard lines and
pink outlines identify geometry over light/dark app content without tinting it.
No labels, touch handlers, profiler data or render durations are added.

Each committed update queues visible native descendants; up to four hosts per
component are unioned after clipping against the overlay and recognized clipping/
scroll ancestors. Paper and Fabric tags are resolved independently. Missing, hidden,
zero-sized or failed measurements produce no box, while counts remain available.
Native tags are ephemeral local work and are absent from transmitted render events.
Measurements use window DIPs converted to overlay-local coordinates. Rotated or
transformed surfaces, occlusion by arbitrary siblings, and separate modal/portal
windows are not inferred; mount the host in the actual active root and invalidate
when that root changes. Only one host owns a controller's frames at a time.

Visual updates coalesce every 32 ms with at most 16 pending/visible instances,
128 host traversal steps and 200 ms measurement deadlines. Visual coalescing or
bounds do not change observer counts. Late results are rejected after invalidation,
unmount, stop/reset, host replacement or disposal. Flash hold is normalized to
350–2000 ms, intensity to 0.25–1. Repeated updates extend the existing box's hold.
Reduced motion defaults to enabled until native accessibility resolves and forces
non-flashing outlines. Outlines persist until invalidation or removal, within the
16-box budget; they are not a continuous layout tracker.

**Forward scrolling and imperative layout changes to `overlay.invalidate()`.**
For example, call it in the application's existing `ScrollView.onScroll`, navigation
transition and animation/layout handlers. This clears old geometry; the next observed
update measures fresh bounds. A non-interactive overlay cannot observe every native
scroll by itself. Root layout, dimensions, app background, stop/reset, unmount and
host disposal also clear frames. No continuous polling, touch interception or global
ScrollView monkey-patching is installed. On target changes, the desktop stops the previous exact runtime before starting
the next. Leaving Re-renders also stops its owned baseline; capture does not
automatically resume when returning.
Dispose with `overlay.dispose()` along with the logger and observer during teardown.

## Desktop workbench

Open **Re-renders**, select one project/Metro/app runtime, and choose **Start tracking**.
The table ranks distinct component instances by cumulative re-render count, highest
first, with separate mount counts. Search by component name or instance ID and filter
instances with/without a retained unmount. Fifty rows are shown per page. Select an
instance using a pointer or keyboard to inspect its latest 20 retained commits,
observed changes, possible parent influence, Unknown reasons, redacted/unavailable
previews, and reference-only changes. Narrow windows use Back; wide panes reuse the
shared divider, focus restoration, spacing, fonts and theme primitives.

**Reset baseline** seeds new instance IDs and counts. **Clear history** removes only
this runtime's retained Re-renders events; it does not reset the observer's cumulative
counts or clear Console/Network history. Console and its Clear exclude diagnostic
render events. History is reconstructed from authenticated events in the selected
runtime and baseline, capped at 512 instances and 20 commits each. Event eviction
can remove a row or an earlier change; a missing event does not mean no rendering.
Unmount-only events cannot establish counts and do not create invented zero rows.
No history is exported or persisted across desktop restarts.

Start/reset/stop/highlight commands serialize through the agent. Starting another
target stops previously tracked targets first. Selection/view cleanup sends a stop
for the captured runtime and baseline; a stale stop cannot stop a replacement
baseline. Disconnect retains at most 16 session descriptions, subject to current
workspace/runtime ownership, so event history remains read-only until cleared,
evicted, replaced or the workspace is removed. Reloads never inherit old baseline
counts. Removing a workspace releases its retained metadata and diagnostic events.

Expand **On-device highlights** for Off/Outline/Flash, hold and intensity settings.
Enabling desktop highlights requires the selected runtime's verified device binding
in Preview and the optional mounted SDK host. The main process enforces that binding
gate. Off remains available to clear highlights. Pure SDK integration controls run
inside their own application and do not themselves perform external device binding.
A last acknowledgement reports effective mode and host readiness; it is not a live
accessibility feed. Product-level bound-device highlights now have BKB-083 native/Electron acceptance;
the standalone SDK host geometry retains its separate BKB-081 evidence.

**Open component source** resolves an event retained in the exact runtime, baseline
and instance. The main process derives the path from that event, validates it inside
the verified workspace using the existing source resolver, and uses the configured
workspace/global editor. The configured mouse shortcut (middle click by default)
and keyboard shortcut work on the source action as well as ordinary click/Enter.
Cleared, stale or unavailable source metadata produces an explicit error instead of
searching for similarly named files. No shell string or renderer-supplied source path
is accepted.

Run `pnpm test:renders-desktop` after building. The Electron check uses a controlled
commit hook through the actual paired SDK socket and records Sheet/Vinyl, responsive
and editor evidence under `.bkb-local/evidence/renders-desktop`. It verifies the
workbench and transport; it does not replace the native fixture/geometry acceptance.

## Count basis and private renderer adapters

The count is **committed component work**, rather than function invocations,
commit count, native drawing operations or profiler samples. Mounts have
`mountCount: 1` and `renderCount: 0`; pre-existing components begin at zero.
Updates increment the instance's re-render count. Unmounts produce their own event.
Distinct mounted fibers receive distinct IDs even when their names match.

The current adapters recognize React 16.11+ `effectTag` and React 17/18/19 `flags` with
performed-work evidence. Current/alternate identity prevents reused bailout fibers
with old flags from being counted again. Function, class, forwardRef and simple-memo
components are observed; memo wrapper containers are not double-counted. Native
probes include `memo`, `PureComponent`, class updates and Strict Mode. A double
function invocation in development still produces one observed committed update.
Other private layouts, generations/minors and runtime combinations retain explicit
verification gaps; recognizing a generation is not full compatibility evidence.

## Changes, privacy and confidence

Events use the existing version-1 render-event schema. Committed events include
baseline/instance identity, name, backend/renderer ID, mount/update phase, cumulative
counts, causes, bounded changes and optional source metadata. Unmount events retain
baseline/instance identity. App values are copied into immutable textual previews
at observation time; the observer retains weak identity tokens rather than mutable
application references or fiber trees in its saved snapshots.

Supported comparisons use `Object.is` semantics:

- Props and class-state own data fields are compared individually.
- State/reducer hooks use physical hook-chain indexes such as `hook[0]`, not guessed
  source variable names. Recognized external-store queue shapes can expose their
  stored snapshot; BKB-083 verifies the approved native hook and legacy-subscription cases.
- React 18/19 context dependency values can be compared where present.
- React 16/17 dependencies do not expose committed context values. The observer does
  not read the restored context default and present it as the consumed value.
- Different object/function identities with equal available previews are labeled
  `reference-only`. This means equal visible previews, not proof of equal closures,
  semantics or arbitrary deep values. In-place mutation with the same identity is
  not a reference change.

All observable changed categories can appear together. An observed own change has
`confidence: observed`. With no own change, a known rendered parent is only
`confidence: possible`, and only when the child's observable fields are complete.
Opaque hooks, unavailable/truncated/redacted values, omitted fields or unexplained
scheduling produce Unknown rather than an asserted parent cause. Accessor fields
are unavailable; their getters are never invoked to generate previews.

At most 512 instances, 8,192 visited fibers per traversal, 16 roots per renderer,
20 props/state fields, 20 hook nodes, 8 context dependencies and 10 changes per event
are retained/processed within the observer's declared limits. Field labels are
capped at 128 characters and previews at 256 characters. Long scalar identities,
accessors and unsupported scalar types are not retained as raw values. Sensitive
field names and nested object keys use the shared redaction rules; redacted values
are not compared or retained as raw identities. Incomplete evidence is marked
`truncated` and restricts attribution. The existing SDK queue/history budgets can
drop events under load; later cumulative counts do not depend on every intermediate
event being retained. No diagnostic history is persisted or exported by the app.

Source labels come from the optional `__bkbSource` Babel metadata or legacy React
`_debugSource`; unavailable source stays absent. The inspector Babel plugin now
hoists metadata once per JSX site so metadata does not create new prop references
on each render and defeat memo/PureComponent bailouts. Production/dependency
exclusion remains verified. No hook names, source lines or causes are fabricated.

## Verification and remaining scope

The native scenario uses the same three approved Android fixtures:
RN 0.62.3/JSC/React 16.11, RN 0.70.15/Hermes/React 18.1, and Expo 58.0.26 with
RN 0.88.1/Hermes/React 19.3. The Expo fixture preserves its
[documented SDK 58 entry setup](https://docs.expo.dev/versions/v58.0.0/).
Source/metadata and control fixtures are temporary and restored after each run.
`BKB_ANDROID_SERIAL=... pnpm test:renders-native <fixture>` verifies real prop,
hook and class-state transitions, reference-only props, context/unknown distinctions,
possible-parent and opaque-hook cases, bailout exclusion, mounts/unmounts, baseline
reset, stop and SDK command/event delivery. Strict Mode invocation deltas are recorded
separately from committed counts. Packed SDK output passes ES2015 parsing,
production-off isolation and a TypeScript 3.8 consumer.

Exact evidence is in `compatibility/render-observer-verification.json` and
[native acceptance](RENDERS-ACCEPTANCE.md). BKB-083 adds actual Electron-to-native
binding/highlight controls, independent clipping geometry, taps, scroll/layout,
Android reduced-motion changes, supported rotation, batching, external stores,
keyed lists, source editor, project/device-filter changes, reload and disposal.
Run `BKB_ANDROID_SERIAL=... pnpm test:renders-native <fixture> --acceptance`.
The smaller `--overlay` mode retains the original SDK host checks. No fixture
projects or React-version matrix were added.

Native iOS, physical devices, other intermediate minors, interrupted concurrent
work, virtualized-cell recycling, arbitrary transforms/occlusion/modal windows and
long-session/load behavior retain explicit gaps. Expo preserves its portrait lock;
RN 0.62 and 0.70 cover native rotation. S10 completion is limited to the documented
three-fixture scenario coverage, with S11 hardening/release work still open.

The React 16–18 range includes the React 17 adapter. Representative actual React
reconciler checks pass 16.11.0, 17.0.2 and 18.3.1 using isolated `react-test-renderer`
packages in Node, without adding mobile fixtures. Run `pnpm test:react-renderers`;
use `node scripts/react-renderer-compat.mjs --prepare` once to install those exact
test-only dependencies. This optional check stays separate from routine verification.
The lower bound matches the React 16.11 dependency of RN 0.62. React 17 uses
[performed-work flags](https://github.com/facebook/react/blob/v17.0.2/packages/react-reconciler/src/ReactFiberFlags.js);
its [context dependencies](https://github.com/facebook/react/blob/v17.0.2/packages/react-reconciler/src/ReactFiberNewContext.new.js)
lack committed values, so context attribution stays Unknown. The Node proof does
not establish native coverage for each RN minor using React 17; the three approved native
fixture results remain separately scoped.
