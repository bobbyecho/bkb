# @bkbdev/core

The BKB development SDK: logs, network, console, element inspector, Reload, Storage and
Images for the BKB desktop, started from one import. Development only; release builds
contain no configuration and do not connect.

Install it in your app as a devDependency: `npm install -D @bkbdev/core`, `pnpm add -D @bkbdev/core`
or `yarn add -D @bkbdev/core` (`npx @bkbdev/cli init` does this). Until it is published, build the
repository and use the archive `pnpm test:sdk` writes to `.bkb-local/artifacts`. Do not install
the desktop workspace into the app.

Bundling needs the package in every build, release included: Metro loads the Babel plugin and
resolves `@bkbdev/core/register`, which is empty in a release bundle. Do not prune devDependencies
(`--omit=dev`, `NODE_ENV=production` installs) before Metro runs.

## Quick start

`npx @bkbdev/cli init` makes the changes below and writes `bkb.config.json`. By hand it is two
changes per project, then connect the project in BKB (it writes `bkb.config.json` with the
detected native application ID; keep that file out of version control):

```js
// babel.config.js
plugins: ['@bkbdev/core/babel'],

// index.js: the first import
import '@bkbdev/core/register';
```

Restart Metro with `--reset-cache` once. In development the plugin gives `register` the
project's configuration, the element inspector and Reload start by themselves, and logging
needs no configuration import: `getLogger().log('Loaded orders', { count: 3 })`.

- The plugin acts only for a Metro development bundle. Release builds, Jest and other tools
  get an empty module, no configuration and no token.
- Another configuration location: `['@bkbdev/core/babel', { config: './config/bkb.json' }]` or the
  `BKB_CONFIG` environment variable (the file must be inside the project, so Metro can read it).
- `bkb.config.json` holds `projectId`, `token`, `app` and `metro.port`. The desktop app listens on
  `ws://127.0.0.1:8347` unless that port is taken, so the file needs no endpoint. LAN setup adds
  `connection.endpoint`.
- Without `bkb.config.json` (a teammate who does not use BKB) the app builds and runs unchanged.
- List BKB plugin packages with `bkbPlugins`; switch built-in features off with `inspector: false`
  or `reload: false`.
- Every entry point reads that configuration by itself: `createLogger()`, `createStorageDiagnostics(providers)`,
  `createImageDiagnostics(providers)`, `createAssetRegistry()` and `startBkb(ReactNative)` need no
  arguments for it. Pass `{ config }` (the content of the file) only when the Babel plugin cannot
  find it; `enabled` is a separate option beside `config` and defaults to the file's value.
  Never import the configuration file statically in code that ships: Metro bundles a static
  import into release builds, token included.

## What starts by itself

| Feature                           | Needs                                                             | Switch (Babel option)    |
| --------------------------------- | ----------------------------------------------------------------- | ------------------------ |
| Logger, `getLogger()`             | nothing                                                           | none                     |
| Console capture                   | nothing                                                           | `console: false`         |
| Network (JS `fetch` and XHR)      | nothing                                                           | `network: false`         |
| Network (Android native, images)  | nothing (debug builds only; other build types ship an empty stub) | `nativeNetwork: false`   |
| Element inspector                 | nothing                                                           | `inspector: false`       |
| Reload (Cmd+R in BKB)             | nothing                                                           | `reload: false`          |
| Source locations for jump to code | nothing                                                           | `source: false`          |
| Storage                           | `@react-native-async-storage/async-storage` installed             | `storage: false`         |
| Images                            | `Image`, `ImageBackground` or `expo-image` in your JSX            | `images: false`          |
| Asset registry                    | nothing                                                           | `assets: false`          |
| Re-renders                        | `@bkbdev/plugin-renders` listed in `bkbPlugins`                   | leave it out of the list |
| Zustand                           | `@bkbdev/plugin-zustand` listed in `bkbPlugins`                   | leave it out of the list |
| React Query                       | `@bkbdev/plugin-react-query` listed in `bkbPlugins`               | leave it out of the list |

Each feature is checked by the BKB desktop from what the running app reports; the Plugins
group of its sidebar shows which plugins are on. What each plugin shows, hides and can do is in
[PLUGINS.md](../../docs/PLUGINS.md).

## Advanced

Everything below is the explicit API behind the setup above, for projects that manage their
own configuration, add custom channels or need a feature the automatic setup does not cover.
It predates the Babel setup and still works.

## Generic logging contract

```ts
import { createLogger, installConsoleCapture } from '@bkbdev/core';

// Needs `import '@bkbdev/core/register'` first; extras such as `tags` go in the options object.
const logger = createLogger();
logger.log('Loaded orders', { count: 3 }, { level: 'info', correlationId: 'load-orders' });
logger.channel('sqlite').log('Query complete', { statement: 'SELECT id FROM orders' });
logger.table('Orders', [{ id: 1, status: 'ready' }]);
const span = logger.startSpan('Load orders');
span.end({ count: 3 });
// Alternatively, call span.fail(error). Only the first settlement is recorded.

const capture = installConsoleCapture({ logger });
capture.dispose();
// Disconnect when the development integration is disposed.
logger.disconnect();
```

Channels are arbitrary names. SQLite/Redux examples are application-authored logs,
not built-in adapters or access to those systems. Span durations describe the
explicit operation; this API does not start profiler recordings.

Repeated valid initialization with the same project ID, endpoint, token and app
identity returns the same logger. The first configuration's tags/metadata/reload
callback remain active. Configuration is snapshotted; changing the caller's object
does not redirect an existing logger. Disconnect before deliberately replacing its
configuration. A stale disconnected handle cannot remove its replacement. Channels
and spans created before disconnect become inert. At most 16 generic loggers are
registered per JS runtime; invalid configuration/capacity rejection yields an inert
`disconnected` logger instead of opening a socket.

Use `getConnectionState()` for `disabled`, `connecting`, `connected` or `disconnected`.
Transient failure retains a bounded queue and retries with backoff up to 30 seconds.
Connection/handshake and ACK waits are five seconds. Policy close 1008 stops retries;
explicitly disconnect and recreate with corrected pairing configuration. There is no
durable delivery guarantee. `getDroppedEventCount()` counts queue eviction, oversized
rejection and buffered events discarded on disconnect; an unacknowledged event may
already have reached BKB. Agent retention/native-drop counters are separate.

Capture is bounded to 200 queued/in-flight events and 1 MiB of serialized UTF-8,
with one unacknowledged batch. One event must fit 59,000 bytes and batches fit 60,000
bytes including overhead. Payloads have depth/node/string/property/array limits and
visible truncation markers; getters/functions are not executed. Tags are bounded
and known sensitive keys are redacted. Logging methods contain serialization faults.
These heuristics do not detect every secret; avoid logging sensitive application data.

## Console fallback and production behavior

Set `installConsoleCapture({enabled: __DEV__, logger})` only when intentionally using
SDK console fallback instead of CDP console collection for that runtime. Importing
the SDK or calling createLogger does not patch console. The opt-in installer captures
log/info/debug/warn/error into the `console` channel under the Custom SDK
source, preserving original console calls, returns and exceptions. It does not capture
console.table, engine exceptions that bypass console, or native logs.

There is one console owner per JS runtime, including duplicate SDK module copies.
Repeated installation for the same logger returns its handle; another owner receives
`unavailable`. The handle reports `installed`, `disabled` or `unavailable`. Dispose or
logger shutdown restores owned methods; third-party replacements are preserved.
Reentrant logging is suppressed. Unbound CDP and SDK transports are not deduplicated
by message text or app name: choose one collection path to avoid intentional overlap.
Metro build-output collection remains independent.

`enabled: false` returns inert APIs before reading connection/provider/payload data.
In React Native, `__DEV__ === false` also forces SDK entry points and console capture
off even if enabled was true. The guard does not promise zero release bundle bytes;
keep application setup development-only and let the app bundler remove unused code.
Outside RN, where **DEV** is absent, the explicit enabled flag controls activation.

## Optional asset metadata registration

`@bkbdev/core/assets` is independent of logs and Images. Create one registry outside
render using the development pairing configuration. It opens a separate authenticated
runtime connection; matching app names do not associate transports or devices.

```ts
import { createAssetRegistry } from '@bkbdev/core/assets';

export const assets = createAssetRegistry();

export function registerKnownAssets(): boolean {
  return assets.register([{ id: 'brand-logo', name: 'logo', type: 'png', scales: [1, 2] }]);
}
```

Call registration when `getConnectionState()` is `connected`. `register` returns
false when disabled/disconnected, invalid, too large or busy with an unacknowledged
batch. A true return means sent, not durable delivery. Batches contain 1–20 metadata
entries and must fit the transport frame budget; the SDK retains no asset history
or offline replay queue. Later batches upsert the same IDs. Omit dimensions unless
known. This API accepts metadata only, not file contents, URLs, previews or native
handles. It reports registered assets, not which assets were displayed or unused.

The agent acknowledges accepted batches in order. Missing acknowledgement stops
the connection after five seconds. Heartbeats expire abandoned JS connections.
After reconnect/reload, register the app's known metadata again; previous pages are
invalidated by runtime/registry generations. `disconnect()` disposes the connection
and timers. A disabled registry does not inspect metadata or access WebSocket.
The desktop inventory is bounded to 1,000 entries and 1 MiB; capacity violations
produce an error rather than an apparently complete truncated inventory.

The Assets SDK entry has an explicit legacy subpath package for Metro versions that
do not support package exports. ES2015 parsing, TypeScript 3.8 declarations and
bundling are verified in the three approved fixtures; no new device-execution claim
is added. Visual Asset Explorer UI and previews remain separate work.

## Optional read-only Storage

`@bkbdev/core/storage` exports `createStorageDiagnostics`, `createAsyncStorageProvider`
and the small project-defined `ReadOnlyStorageProvider`/`StorageIntegration` types.
Register providers once outside render with development-only enablement. The SDK
accepts readers through dependency injection and never imports AsyncStorage or a
native library itself. Providers expose only `listKeys` and `readValues`; no mutation
command exists. See [Storage setup and limits](../../docs/STORAGE.md) in the source
repository for namespace identity, disposal, redaction and native compatibility.

## Logging API

```ts
import { createLogger } from '@bkbdev/core';

// Normally nothing else is needed: the project's bkb.config.json is used. Pass it yourself
// only when the Babel plugin cannot find the file:
export const debug = createLogger({
  config: {
    projectId: 'copy-from-bkb',
    token: 'copy-from-bkb',
    app: { id: 'com.example.app.dev', name: 'Example application' },
    // Only when BKB listens somewhere other than ws://127.0.0.1:8347, for example over the LAN:
    // connection: { endpoint: 'ws://192.168.1.20:52000' },
  },
});

debug.log('checkout', { orderId: 'example-order' });
debug.channel('sqlite').log('query', { statement: 'SELECT ...', durationMs: 12 });
debug.table('results', [{ id: 1, name: 'Example' }]);
const span = debug.startSpan('load-products');
span.end({ count: 1 });
```

The examples contain placeholders, not working pairing credentials. Connect the
application folder in BKB, open Connections, and use Copy SDK setup. Keep local
tokens outside committed production configuration. Android can reach the desktop's
loopback listener using `adb -s DEVICE_SERIAL reverse tcp:PORT tcp:PORT` for the
actual BKB port. Direct LAN access is not enabled in this implementation.

Public operations:

- `log(name, payload?, options?)`: emit a named event, with optional level, tags,
  and correlationId. Root events use channel `custom`.
- `channel(name)`: obtain the same operations within a named channel.
- `table(name, rows, options?)`: emit bounded tabular data; never executes a query.
- `startSpan(name, payload?, options?)`: emit a start event and return an ID plus
  `end(payload?)` and `fail(error)`. A span settles once; repeated terminal calls are ignored.
- `getConnectionState()`: disabled, connecting, connected, or disconnected.
- `getDroppedEventCount()`: events discarded from the SDK's bounded queue.
- `disconnect()`: close transport, cancel retries, and release this logger identity.

Log methods are synchronous and best effort, not persistence acknowledgments.
Payload limits, cycles, inaccessible fields, and sensitive keys receive explicit
markers/redaction. Logging failures must not replace the application's original
return value or error. Disabled loggers do not connect or inspect payloads.

The transport bounds queued and in-flight events to 200 and retries with capped
backoff. One batch waits for an agent acknowledgment before another batch is sent;
that acknowledgment means in-memory acceptance, not durable persistence. Delivery
is not guaranteed after disconnect or a failed socket send. The desktop
deduplicates retained event IDs per target and displays capture drops.

Logs contain app-declared identity. Device/process binding requires separate proof;
the SDK alone does not establish a device serial, UDID, or native process. Expo Go
is excluded; use an application-specific Expo development/native build.

## Optional Images integration

`@bkbdev/core/images` supplies `createImageDiagnostics` and the bounded image lifecycle
observer. `@bkbdev/core/images/react` supplies `createTrackedImage` for RN Image,
ImageBackground and the separate Expo Image provider. React is an optional peer;
the base logging SDK still imports no React or native module. Disabled instrumentation
opens no socket and preserves original callbacks. See [application setup and precise
coverage](../../docs/IMAGES.md), including legacy Metro entries, source metadata,
privacy, captured thumbnails, producer drops and cleanup. Expo Go is unsupported.

## Automatic image diagnostics (development only)

Add `[require.resolve('@bkbdev/core/images/babel'), {root: __dirname}]` to the existing
Babel plugins array, preserving the application's preset/plugins. Create one
`createImageDiagnostics` connection from `@bkbdev/core/images`, declaring the installed
RN/Expo Image providers with `instrumentation: 'babel-jsx'`. Call
`installAutomaticImages(images, {pixelRatio: PixelRatio.get()})` from
`@bkbdev/core/images/automatic` before the first app render. Keep enabled gated by **DEV**.
The setup uses public callbacks and does not require changing every Image import.

Coverage is transformed application JSX for supported named/namespace imports only.
Dynamic createElement/require, dependency components and prefetch are not intercepted.
Production Babel output excludes the automatic helper. Late registration does not
remount images; reload with setup before the first render. Explicit wrappers in
`@bkbdev/core/images/react` remain the fallback. At integration shutdown, unmount, release
the automatic registration and disconnect the images connection. Expo Go is excluded.
Use SDK and desktop artifacts from the same build. Native evidence currently covers
RN 0.62.3, RN 0.70.15 and Expo 58/RN 0.88.1 with expo-image 58.0.18 on Android only.

## Console and native process binding

Base SDK connections advertise a guarded development native-log challenge when the
RN host provides it. Use the actual native package/bundle ID in `app.id`. Select the
SDK runtime and device in BKB, then verify binding before Native Logs capture. The
SDK does not replace the native hook or patch console. Capability and coverage limits,
including Android evidence and unverified Simulator support, are documented in
[Console and Native Logs](../../docs/CONSOLE-NATIVE.md).

For Metro bundle build/error output, the optional Node-side
`require('@bkbdev/core/metro-reporter')` exposes `middleware`, `update` and `close`.
Compose the existing `server.enhanceMiddleware` and explicitly attach its JSONL output
in Connections. See the setup above for complete ownership, retention and restart
rules. This integration does not forward client JS logs or all terminal output.

## Refresh a selected development runtime

Pass `reload: () => DevSettings.reload()` to the enabled development logger, importing
`DevSettings` from `react-native`. Register it on the first createLogger call; existing
logger instances retain their initial configuration. BKB advertises Refresh only on
connections with this callback. The SDK remains independent of React Native imports.
An acknowledgement means the callback returned, not that the new runtime is ready.
The desktop never falls back from one selected runtime to a Metro broadcast.
See [Refresh](../../docs/REFRESH.md) for shortcut and broadcast scope.

## Optional runtime identity metadata

Logger configuration accepts `runtimeMetadata` with `platform`, `reactNativeVersion`,
`reactVersion`, `engine`, `architecture`, `build` and `workflow`. Register it on the
first logger creation. Metadata is a declaration, not evidence of a native device,
process, Metro relationship or compatibility. Omit unknown fields rather than copying
workspace dependency versions as if they were observed runtime values.

The SDK advertises capability version 1; older SDK connections remain usable with
no capability version declared. Unsupported capability versions and explicitly
declared `workflow: 'expo-go'` are rejected before registration. See
[identity and capability contracts](../../docs/IDENTITY-REGISTRY.md).

## Optional element inspector

`@bkbdev/core/inspector` exports `createReactNativeInspector`. Create the provider before
the first logger for the app, including loggers initialized by imported modules:

```ts
import * as ReactNative from 'react-native';
import { createReactNativeInspector } from '@bkbdev/core/inspector';

let applicationRoot: unknown;
const inspector = createReactNativeInspector({
  root: () => applicationRoot,
  native: () => ReactNative,
});
const logger = createLogger({ inspector });
```

Set `applicationRoot` from a mounted native root View's callback ref, preserving
application refs, and use `collapsable={false}`. Clear it on unmount. The native
callback supplies the application's own React Native module; this optional entry
has no hard React Native import. Disabled/production initialization does not read
these callbacks or open transport. Call `inspector.dispose()` and disconnect the
logger when removing the integration. Logger reuse does not hot-swap providers.

The provider contract has `enabled`, stable `instanceId`, `measure()`,
`inspect(x, y, index?)` and `dispose()`. BKB sends bounded requests over that logger's
authenticated connection. Supported development renderer hooks supply hierarchy,
read-only props and source metadata; unsupported/missing roots return errors.
Children and accessors are omitted, functions become markers, and known credential
keys are redacted. Hierarchies and props have explicit budgets; oversized results
fail instead of returning partial JSON. No Fiber tree or profiler recording is sent.

Compose `@bkbdev/core/inspector/babel` with the existing RN/Expo Babel preset and
`{root: __dirname}` for development JSX file/line/column metadata. Dependencies,
outside-root sources and production transforms are excluded. This identifies JSX
usage, not a component function definition. Desktop inspect mode supports configurable
mouse/keyboard navigation and Open in editor. Expo Go is unsupported.

For automatic iOS Simulator orientation, the optional `BKBInspector` pod is included
under `@bkbdev/core/inspector`. Add it to the existing application Podfile target with
`:path => '../node_modules/@bkbdev/core/inspector', :configurations => ['Debug']`, run
`pod install` and rebuild the development app. For Expo CNG, append the optional
`@bkbdev/core/inspector/expo` config plugin to existing plugins and rebuild the development
client. Keep the existing React Native/Expo presets and native configuration.

The debug-only module reads foreground UIKit interface orientation on the main queue.
The provider reports it as optional `InspectorGeometry.interfaceOrientation` using
the authenticated inspector connection. There are no orientation subscriptions or
new transport sockets. Native module lookup errors/unavailable orientation become
bounded inspector failures. Generic SDK logging and Android inspection do not require
this pod, and disabled/production initialization does not access it. Legacy iOS
portrait inspection remains available without it; landscape requires the native
measurement. See [setup, tested combinations and limits](../../docs/ELEMENT-INSPECTOR.md).

The built-in provider now reports an opaque optional `InspectorGeometry.rootId` for
the active native View. Weak keys avoid retaining a history of roots. Returning a
different native object invalidates older inspection frames even with identical
bounds; missing/replaced roots and asynchronous lookup failures produce safe errors.
For Modal/portal surfaces, return the active modal View ref and restore the main ref
after dismissal. Use `collapsable={false}` and suspend with null while no root is ready.

The Babel metadata plugin accepts optional `sourceRoots`, up to 16 additional absolute
source directories, for shared JSX outside the app. Keep `root: __dirname` at the app;
file hints remain app-relative and the desktop separately enforces workspace/sibling
file ownership. Dependencies and production JSX stay excluded. Compose the existing
Metro defaults and shared React resolution. See [inspector acceptance](../../docs/INSPECTOR-ACCEPTANCE.md)
for setup and the native matrix. Renderer APIs report native descendant props/source
for some composite entries, and RN 0.62 owner ancestry can stop at memo/forwardRef.

## Network lifecycle capture

`@bkbdev/core/network` exports `installNetworkCapture({enabled, onEvent})`,
`createNetworkReporter(logger)` and `javascriptCoverage(capture)`. Typed lifecycle
events populate the Electron Network table through the existing paired logger.
Headers and already-materialized text/JSON bodies have bounded redacted previews;
binary/stream bodies are omitted. Capture never reads application response streams.
Disposal restores owned hooks without cancelling application requests.

`installAndroidNetworkCapture` supports optional debug-only OkHttp metadata capture
with the supplied Java helpers and an app-owned client builder/native rebuild.
Choose JS or native mode for the same HTTP path. See [Network inspector](../../docs/NETWORK.md)
for setup, exact per-API coverage, native limits and recorded verification.

## Committed re-render observer

`@bkbdev/core/renders` exports `createRenderObserver({enabled: __DEV__})`. Pass the
provider as `renders` to the existing logger. Tracking starts explicitly through
the scoped agent start/reset/stop commands; registration does not start profiling
or enable an overlay. The observer emits committed-work counts, bounded before/after
changes, conservative causes and available source labels over the paired SDK socket.
Call `logger.disconnect()` and `renders.dispose()` when the owning debug session ends.
See [Re-renders setup](../../docs/RENDERS.md) for supported generations,
context/hook limits, production guards and native evidence. Optional `createRenderOverlay` and `/renders/react` host setup add non-interactive
outline/flash highlights, with reduced motion and bounded geometry updates.
Forward scroll/layout changes to `overlay.invalidate()` and dispose the controller
on teardown. The desktop Re-renders tool provides scoped controls, ranked instances,
bounded change history and source navigation.
