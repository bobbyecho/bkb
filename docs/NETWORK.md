# Network inspector

BKB-040 through BKB-043 provide an optional SDK collector and the Electron Network
workbench. Select a project, Metro binding, device and one app/runtime. Network uses
that exact runtime's authenticated SDK events; desktop selection never assigns the
origin of an incoming request. Image requests, their facts and the Android library adapters
have their own guide: [NETWORK-IMAGES.md](NETWORK-IMAGES.md).

## Setup

JavaScript `fetch` and XMLHttpRequest capture start with `@bkbdev/core/register` in
development; `network: false` in the Babel options switches it off. On Android debug
builds the native layer (below) starts too. Nothing else is needed.

## Explicit JavaScript setup (advanced)

```ts
import { createLogger } from '@bkbdev/core';
import {
  installNetworkCapture,
  createNetworkReporter,
  javascriptCoverage,
} from '@bkbdev/core/network';

const logger = createLogger();
const reporter = createNetworkReporter(logger);
const capture = installNetworkCapture({ onEvent: reporter.onEvent });
reporter.reportCoverage(javascriptCoverage(capture));

// At the end of this debugging session:
capture.dispose();
reporter.reportCoverage(javascriptCoverage(capture, false));
```

Use the existing paired logger for the originating application. Install once,
before requests start. `createNetworkReporter` forwards events through the reserved
`bkb.network` channel, independently of Console. Existing low-level `onEvent`
callbacks remain supported; logging to an arbitrary channel does not populate
Network. The reporter does not open another connection.

`installNetworkCapture({ enabled, onEvent, target? })` returns `status` (`installed`,
`disabled`, `unavailable`), independent `coverage.fetch`/`coverage.xhr` flags,
`getDroppedEventCount()` and `dispose()`. The optional target supports isolated hosts;
React Native defaults to `global`. Production (`__DEV__ === false`) and disabled
installation do not inspect the target or callback. A stable callback identifies
an existing installation; competing callbacks do not stack wrappers.

Disposal ends tracked requests as `interrupted`, detaches owned listeners and
restores hooks still owned by the collector. It never aborts application requests
or overwrites a later third-party hook. Capture failures and sink exceptions are
contained. Tracking is capped at 128 requests, callback queuing at 256 events.
The drop counter includes overflow, callback and instrumentation failures; it is
not a count of complete missing requests.

## Data, privacy and timing

Version-1 `NetworkEvent` is a typed start/end union. Every event carries a request
ID, transport, method, sanitized URL and epoch timestamp. End events include an
outcome, completion boundary, optional status, elapsed duration and response data.
Concurrent requests and reused XHR instances have separate IDs. HTTP errors such
as 503 remain responses; request failures, abort, timeout and interrupted capture
are distinct outcomes on the JavaScript path.

Preview limits apply before SDK transport:

- URLs are kept whole (query, fragment and user information included) and capped at
  2,048 characters. Nothing is redacted: see decision 0009.
- Headers use at most 32 names, 128 characters per name and 256 per value, values
  included as sent (Authorization and Cookie too); one constant owns the limits for the
  JavaScript hook, the native bridge and the wire schema. Header previews are normalized
  summaries rather than raw wire headers.
- Request string bodies and already-materialized response text are captured whole
  (BKB-171, [plan](NETWORK-DETAIL-PLAN.md)). The event carries the first 32 KB of the
  raw text (not parsed), its UTF-8 size and whether it is cut. A longer text is sent
  once to the agent on its own `network-body` wire message in frames of at most
  192 KiB, from its own bounded SDK queue, never as log events. The agent keeps full
  bodies in memory up to the "Network bodies and long log values kept in memory" preference (100 MB by
  default, oldest first out) and drops them with their workspace, runtime or a reload.
- Binary, Blob, FormData, unknown bodies and response streams are explicitly omitted.
  The collector never clones, reads, locks or cancels application response streams.
  An RN polyfill's already-materialized string body can be previewed; unsupported
  representations display an omission reason. XHR text is observed only at load.

End events may also carry, from a native collector only: `bytes` (body bytes the app read,
not the wire size of a compressed body), `ttfbMs` (request sent to headers), `protocol`,
`redirects` (up to 10 hops of URL and status), `httpCache` (`network`, `cache` or
`conditional`) and `image` (format, natural size, animation and alpha read from the first
bytes of an image body). Both phases may carry `hint: 'image'` when the capture knew the
request loads an image. Every one of these is absent when unknown, never zero. The wire
version stays 1; an SDK older than the desktop simply never sends them.

Fetch completes at **headers**, XHR at **load**. Duration uses the monotonic clock
where available; this is elapsed collector time, not DNS/TLS/server breakdown.
Fetch body errors or cancellation after headers are outside that lifecycle. Final
response URLs and redirect flags are shown where the runtime exposes them. Fetch
returns a chained promise: response/error objects, arguments, receiver and abort
signal are preserved, while promise identity and microtask timing can differ.

XHR opened synchronously by the original fetch implementation is suppressed as a
duplicate. Distinct calls to the same URL remain distinct. Synchronous sink traffic
is muted to prevent recursion. Deferred custom polyfills, cached pre-installation
references and asynchronously scheduled sink traffic require consumer handling.
RN native XHR requires abort/reset before reopening a completed instance; native
constraints and exceptions are preserved.

## Image requests

A row is an image row when the first of these holds ([plan](NETWORK-IMAGES-PLAN.md),
decision D1; one function, `isImageRow` in `packages/protocol`, owns it): the capture
marked it (`hint: 'image'`, or image details on the end event); the response
`content-type` starts with `image/`; the request `accept` starts with `image/`; or, only
while no response exists yet and the request names no `accept`, the URL path ends in an
image extension. The transport does not matter, so a `fetch` that returns an image is an
image row. Images served from a library's memory or disk cache make no request and have
no row.

An image library adapter reports a load as a separate `image-load` event on the same
`bkb.network` channel: URL, start and end time, library (`fresco`, `glide`, `coil`,
`picasso` or `other`, with a version), the size the image was loaded for, the decoded
bitmap size and an error. `networkRows` attaches it to the HTTP row as `row.load` when the
URL is exactly equal and the time spans overlap; with several candidates the earliest row
that no other report claimed wins. A report that matches no row is dropped and counted in
`unmatchedLoads`, returned next to `coverage`.

## Android native HTTP (automatic in debug builds)

`@bkbdev/core` ships an Android library (`android/`) that React Native autolinking links with
no developer code. Its `BKBNetworkPackage` is registered in every build type, but what it
does depends on the build type:

- `debug`: wraps React Native's shared `OkHttpClientFactory` so one application interceptor
  sees every request made through that client, including Fresco image loads and expo-image
  (its Glide module takes React Native's shared client; verified on Expo 58), and starts the
  `BKBNetwork` bridge module. `@bkbdev/core/register` subscribes to it. With the Gradle plugin
  ([below](#image-libraries-and-the-gradle-plugin-android-layer-1)) the same interceptor is also
  on every other OkHttp client in the app.
- `release`, `debugOptimized` and every other build type that falls back to them: an empty
  stub. No interceptor class, no provider or initializer in the merged manifest, and the
  bridge module does not exist.

An app with its own build type (for example `staging`) needs `matchingFallbacks = ['release']`
in that build type so Gradle picks the stub; without it the build stops instead of silently
choosing the debug code. Turn the feature off with `nativeNetwork: false` in the Babel
plugin options.

**Bridge payload.** The `bkbNetwork` event carries a batch `{ "batch": [item, ...] }` of at
most 20 items; a single item object is accepted too. An item is a network event (`phase`
`start` or `end`, with the fields above plus `requestHeaders` and `responseHeaders` objects)
or an adapter event (`kind: 'image-load'`). `installAndroidNetworkCapture` validates every
field, drops what is invalid, normalizes headers like the JavaScript path and passes
adapter events to `onImageLoad` (the reporter logs them as `image-load`). Native bodies are
never read, so they stay omitted with the reason "Native collector does not read bodies".
Which of these fields the Android library fills in today is described below; the contract
is [NETWORK-IMAGES-PLAN.md](NETWORK-IMAGES-PLAN.md) section 5.1.

**What each request reports.** One start event and one end event (the shapes are in
[NETWORK-IMAGES-PLAN.md](NETWORK-IMAGES-PLAN.md) section 5.1):

- The full URL, with query, fragment and user information, up to 2,048 characters (decision
  0009), and the request headers as the application set them (OkHttp adds some later, for
  example `Host` and `Accept-Encoding`). Response headers are those the application sees: when
  OkHttp unzips a body it drops `Content-Encoding` and `Content-Length`.
- Headers use at most 32 names, 128 characters per name and 256 per value, with lower-case
  names and repeated names joined by `, `.
- `protocol`, `httpCache` (`network`, `cache` or `conditional`, from OkHttp's `networkResponse`
  and `cacheResponse`), the redirect chain, `ttfbMs` (the request to the final response's
  headers, redirects included) and `hint: image` when the request `Accept` or the response
  `Content-Type` starts with `image/`.
- A body tap (`BKBBodyTap`) wraps the response body. It forwards every read, counts the bytes
  handed to the application's reader and settles once: at the last byte, when the application
  closes the body or when a read fails (`outcome` `response`, `abort` or `error`; a 4xx or 5xx
  body closed unread, as Coil and Picasso do for a 404, still ends as `response` with its
  status). The end event is sent then, with `boundary: load`, `durationMs` from request start to that moment and
  `bytes`. Bodies of `HEAD` requests, `101` responses, `text/event-stream`, empty bodies and
  failed requests are not tapped: their end event comes with the headers (`boundary: headers`).
  If the wrapper cannot be built the application gets the untouched response.
- For `image/*` responses the tap keeps the first 64 KiB, and `BKBImageProbe` reads the format
  and, when the header holds them, the natural width and height and whether the image is
  animated or has alpha (PNG, JPEG, GIF, WebP, AVIF, HEIC, BMP; SVG by content type). Nothing is
  decoded, there is no `BitmapFactory` and no preview is kept. A fact the header does not give
  is left out, never reported as zero.

**Delivery.** Events go into a bounded queue (512 events). One daemon thread sends them to
JavaScript as `{ batch: [...] }`: at most 20 items per emit, one emit every 50 ms, in order.
This replaces the earlier limit of 100 events per second. When the queue is full the newest
event is dropped and counted; `BKBNetwork.getDroppedCount()` returns the total.

**Duplicate rule.** React Native's networking module tags each request with an `Integer` id.
The interceptor skips tagged requests, because the JavaScript hook already reports them with
bodies. Everything else (image loads, native libraries on the shared client) is reported as
`android-okhttp`. The interceptor is added to a client once, however many paths try (the shared
factory and the build-time hook). Verified on the Android emulator with the RN 0.70
fixture: a JavaScript `fetch` produced no native event and an `<Image>` URI produced one.

**Limits.** Native events are forwarded once the app's JavaScript listens, so requests made
before that are not reported. Without the Gradle plugin the interceptor sees only clients built
from React Native's shared factory. An app that calls `OkHttpClientProvider.setOkHttpClientFactory` itself after startup replaces
BKB's wrapper, and other HTTP libraries and WebSockets are not seen. Fresco's and Glide's
memory and disk caches produce no request, so repeated image loads are undercounted here.
`bytes` counts what the application's buffered reader pulled from the body, so a reader that
closes early reports a little more than it consumed. The JVM tests are described in
[NATIVE.md](NATIVE.md) (section 9).

**Image library adapters.** When the debug Gradle transform inserts `BKBHooks.adapterBuilder(id,
builder)` at the start of an image library's builder `build` (plan section 6), the adapter of that
library adds one listener through the library's own documented listener API and reports the
loads it sees as `image-load` items (`{kind, url, startedAt, endedAt, library: {id, version?},
target?, decoded?, error?}`). Every adapter reaches the library by name only (a
`java.lang.reflect.Proxy` over the library's listener interface and public getters, no compile-time
dependency, no `setAccessible`), never changes loading, sizes, caching or requests, installs once
per builder, keeps at most 256 in-flight loads, reports only `http` and `https` URLs and sends at
most 200 items per second (the refused ones are counted and the count is appended to the
adapter's status reason). A load served from a library cache made no HTTP request, so it is not
reported where the library says so. Each adapter ends in one status: `hooked`, `degraded` or
`not-hooked`, with a reason and the version when the detection step registered one.

| Library                   | Hook                                                                             | Reports                                                                                                                                                                                                                                                                        | Status and limits                                                                                                                                                                                                                                                                                                                                            |
| ------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Fresco 2.5.0 and newer    | `RequestListener2` added with `ImagePipelineConfig.Builder.setRequestListener2s` | URL, real start and end, `ResizeOptions` as `target`, failure. No `decoded`: Fresco's listeners expose no decoded size. Loads whose origin extra is `memory_bitmap`, `memory_encoded`, `disk` or `local` are skipped.                                                          | `hooked`. From Fresco 3 the existing set is read with `getRequestListener2s()` and kept; before that the builder has no getter, so a `RequestListener2` the app set on the same builder is replaced (React Native sets only the older `RequestListener` set, which is left alone). Fresco before 2.5 (including RN 0.62): `not-hooked`, "Fresco < 2.5".      |
| Glide 4.9 and newer (5.x) | `GlideBuilder.addGlobalRequestListener`                                          | URL (`toStringUrl` of a `GlideUrl`), `decoded` (width, height, `allocationByteCount` of the Bitmap or BitmapDrawable), `target` from `Target.getSize` when the target answers at once, failure. Only `DataSource.REMOTE` loads. Covers expo-image and react-native-fast-image. | `hooked`. A global listener hears only the end of a load, so `startedAt` is the end minus 10 seconds, enough to overlap the HTTP row of the same load and used by the join only. Animated drawables have no `decoded`. Glide before 4.9: `not-hooked`, "Glide < 4.9".                                                                                        |
| Coil 2                    | `ImageLoader.Builder.eventListener` with a Proxy over `coil.EventListener`       | URL, real start and end, `target` from `resolveSizeEnd` (pixel dimensions only), `decoded` from the result drawable's bitmap, failure. Only `DataSource.NETWORK`.                                                                                                              | `hooked`. Coil keeps one event listener per builder and has no getter, so an `EventListener` the app set on the same builder is replaced.                                                                                                                                                                                                                    |
| Coil 3                    | none                                                                             | none                                                                                                                                                                                                                                                                           | `degraded`, "Coil 3: OkHttp level only". Its `EventListener` is an abstract class, which a Proxy cannot implement; its `Interceptor` is a Kotlin `suspend` interface that cannot be wrapped without changing the coroutine flow.                                                                                                                             |
| Picasso 2.x               | `Picasso.Builder.listener`                                                       | Failures only (`onImageLoadFailed`: URL, error); `startedAt` is the end minus 10 seconds.                                                                                                                                                                                      | `degraded` by design, "Picasso: failures reported, OkHttp level for the rest": Picasso has no documented hook for the source of a successful load. The builder takes one listener and throws `IllegalStateException` on a second; when the app set its own, BKB does not replace it and reports "Picasso: OkHttp level only (the app set its own listener)". |

Verified: JVM tests with look-alike classes that carry the real names and signatures
(`packages/sdk/android-tests`), and on the OPPO phone (Android 11) with the real Gradle plugin,
adapters and JavaScript side together (BKB-232, headless agent, no desktop): Fresco 2.6.0 (the
version RN 0.70.15 resolves), Coil 2.0.0 and Picasso 2.8 on the RN 0.70 fixture, Fresco 3.7.0 and
Glide 5.0.5 (expo-image) on Expo 58, each producing `image-load` items for real loads that
`networkRows` attached to the HTTP rows of the same URLs (`unmatchedLoads` 0). Not verified:
Fresco 2.0.0 (RN 0.62, no transform on AGP 3.5.2), Fresco 2.5.0 exactly, Glide 4.9 to 4.x, Coil
3, Picasso 3, react-native-fast-image, apps that set their own listener on a real library
builder, and the desktop screens (the owner checks them by hand).

**Release proof.** `BKB_ANDROID_SERIAL=<serial> pnpm test:release-noop [fixture...]` builds the
debug, release and (Expo 58) `debugOptimized` APKs of the RN 0.70 and Expo 58 fixtures and
asserts: the debug APK has the real classes, the hook call in the `OkHttpClient` constructor
and the detection asset (so the rest is not vacuous); every other variant holds only the stub
classes of `dev.bkb` (`BKBNetworkPackage`, `BKBNetworkCapture`, `R`, `BuildConfig`), none of the
plugin's strings (`BKBHooks`, `okHttpClientBuilder`, `adapterBuilder`, `BKBAdapters`) in any dex,
no `bkb-native-images.json`, no BKB reference in `OkHttpClient`'s constructor (Expo's R8-minified
release renames it, so the class and string checks cover that one), and no BKB entry in the
merged manifest; the release JavaScript bundle holds no BKB marker and no pairing token (when
the app does not import the config itself); and with a serial the release app starts on a device
with no BKB output. Two environment switches exist for odd setups: `BKB_SKIP_BUNDLE=1` leaves out
the JavaScript bundle step and its check (a git worktree that links a fixture's `node_modules`
needs it, because Metro does not follow the links) and `BKB_GRADLE_JAVA_HOME` gives Gradle its
own JDK while `apkanalyzer` uses `JAVA_HOME` (RN 0.70 builds on JDK 11, `apkanalyzer` needs 17).

## Image libraries and the Gradle plugin (Android, layer 1)

Layer 0 (above) needs no setup but only sees React Native's shared OkHttp client. Glide
(and with it `react-native-fast-image`), Coil, Picasso and any client an app builds itself are
reached by a debug-only Gradle plugin that rewrites a few methods in the app's debug bytecode
([plan](NETWORK-IMAGES-PLAN.md) D4):

- the constructor `okhttp3.OkHttpClient(OkHttpClient.Builder)`: adds BKB's interceptor once
  (`BKBHooks.okHttpClientBuilder`). It is the constructor and not `Builder.build()` because Coil
  2's default client is `new OkHttpClient()`, which never calls `build()`;
- the `build` method of `ImagePipelineConfig.Builder` (Fresco), `GlideBuilder`,
  `ImageLoader.Builder` (Coil 2 and 3) and `Picasso.Builder`: `BKBHooks.adapterBuilder(id,
builder)` hands the builder to the image library adapter. Picasso 3 is not hooked.

Only the build type named `debug` is transformed. `release`, `debugOptimized` and every other
build type are untouched and carry none of it. The plugin never fails a build: a problem
becomes one warning and the app builds without instrumentation.

**Setup.**

- React Native CLI: `npx @bkbdev/cli init` adds one line at the end of `android/app/build.gradle`
  (it skips Expo and a project that pins an Android Gradle Plugin older than 7.2, and prints the
  Kotlin form for a `build.gradle.kts`). By hand:

  ```groovy
  apply from: "../../node_modules/@bkbdev/core/android/bkb-instrument.gradle"
  ```

  Delete the line to undo it. In a monorepo the path follows where `node_modules` is installed.

- Expo: nothing. `expo-module.config.json` in the package makes Expo's autolinking apply the
  plugin to the app (`android.gradlePlugins`, and `android.name: "bkbdev_core"` so that Expo and
  React Native include the library's folder as one project). `android.gradlePath: "android"` is
  required as well: without it Expo's autolinking treats the package as an Expo module and
  leaves its React Native package (`BKBNetworkPackage`) out of the generated `PackageList`, so
  `NativeModules.BKBNetwork` is null and no native event or coverage reaches JavaScript. Verified
  on Expo SDK 58; earlier SDKs are unverified. An Expo project with the `apply from` line as well is fine: the second
  application does nothing.
- Off switch: `bkb.instrument=false` in `gradle.properties` (or `-Pbkb.instrument=false`).

**Requirements.** Android Gradle Plugin 7.2 or newer (the `variant.instrumentation` API) and
Gradle 7.4 or newer. On an older AGP (React Native 0.62 uses 3.5.2) the plugin prints one
warning and skips, and the app stays at layer 0. Built and run: AGP 7.2.1 with Gradle 7.5.1 (RN
0.70) and AGP 9.2.1 with Gradle 9.4.1 (Expo 58). AGP 7.0, 7.1 and 8.x were not built.

**Detection.** For each debug variant the task `bkbNativeImages<Variant>` writes the generated
asset `bkb-native-images.json` from the variant's resolved runtime dependencies: Fresco
(`com.facebook.fresco:fresco`), Glide (`com.github.bumptech.glide:glide`), Coil
(`io.coil-kt:coil*` and `io.coil-kt.coil3:coil*`), Picasso (`com.squareup.picasso:picasso`) and
OkHttp, each with its version. The coordinates come from a provider on the resolution result, so
nothing is resolved while the build is configured. AGP 7.3 and newer add the asset through the
variant's `Sources.assets`; AGP 7.2 has no such API, so the task's folder is added to the
variant's source set and the asset merge task depends on it.

**Coverage.** `BKBNetwork.getCoverage()` resolves what is hooked, built from that asset,
`Class.forName` probes and the adapter registry. `@bkbdev/core/register` calls it when native
capture starts and again after 5 and 20 seconds (Glide and Coil only build once the app first
loads an image) and reports one `NetworkCoverage` entry per library, named like `Fresco 2.5.0`,
`Glide 5.0.5`, `Coil 2.0.0` or `Picasso 2.8`:

| State        | Status        | Meaning                                                                                                                                       |
| ------------ | ------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `hooked`     | `available`   | The adapter reported success. Picasso is `hooked` with "OkHttp level only" once the OkHttp constructor hook ran: requests, but no load facts. |
| `degraded`   | `unverified`  | The build hook ran but the adapter failed or reported nothing; the reason says why.                                                           |
| `not-hooked` | `unavailable` | Nothing ran for a library that is present. The reason is the fix (apply the plugin, AGP 7.2 or newer, rebuild) or "no builder built yet".     |

A library is listed when the asset or a class probe finds it, never because the app might use
it, and `hooked` is never claimed beyond what the adapter or the OkHttp hook reported. The first
OkHttp entry says when the build-time hook is on every client, and a `Native event queue` entry
shows the count of native events dropped because the queue was full. A native copy without
`getCoverage` (an older package) is handled quietly: no library entries.

**Delivery.** One source, two routes ([plan](NETWORK-IMAGES-PLAN.md) section 7).
`android/bkb-network-gradle-plugin` is a Gradle plugin that Expo compiles as an included build.
For React Native CLI, `android/bkb-instrument.jar` is built from the same source when the package
is built (`scripts/build-gradle-plugin.mjs`, run by `pnpm build`; needs a JDK and, the first time,
the Google and Maven Central repositories). The jar is not committed. Its manifest carries the
package version and a hash of the plugin source, `pnpm test:sdk` fails when the jar in the packed
archive does not match the source, and the same value is the transform's `@Input` so Gradle never
reuses a transformed jar from an older plugin. `bkb-instrument.gradle` puts the jar on the
project's own class loader (a separate loader makes AGP reject the transform) and applies the
plugin.

**Limits.** Libraries that bypass OkHttp (`HttpURLConnection`, Cronet, `ImageDecoder` on a raw
stream) are not captured. Fresco, Glide and Coil caches produce no request, so cache hits have no
row. `react-native-fast-image` and an app-owned `OkHttpClient` are reached by the constructor hook
but were not loaded on a device. The `apply from` script relies on a method of Gradle's project
class loader; if a future Gradle removes it the script prints a warning and nothing is
instrumented.

Native iOS HTTP, RN 0.62 native interception and Fabric/TurboModule native integration remain
unverified. The older explicit `installAndroidNetworkCapture` API still exists for custom setups.

## Expo and API coverage

The Network coverage disclosure reports availability per API. The Connections
registry projects this as runtime-reported limited coverage, never full HTTP coverage.

| API                               | Execution evidence                                                                                                                |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Global fetch/XHR                  | Android RN 0.62.3/JSC, RN 0.70.15/Hermes and Expo 58.0.26/RN 0.88.1 development build                                             |
| Configured Android OkHttp clients | RN 0.70.15 and Expo 58 debug fixtures on an OPPO phone, see [NETWORK-IMAGES.md](NETWORK-IMAGES.md)                                |
| Imported `expo/fetch`             | Unverified; not covered merely because global fetch works                                                                         |
| Expo Image                        | Expo 58.0.26 development build: native rows with image facts, joined to the Glide adapter's load (BKB-232). Other SDKs unverified |
| Expo FileSystem                   | Unverified; its native path is not inferred from fetch/XHR                                                                        |
| Native iOS/custom HTTP clients    | Unverified                                                                                                                        |
| Expo Go                           | Unsupported                                                                                                                       |

Missing/unknown bridge versions are unavailable. Cached references and APIs that
bypass global hooks remain explicit gaps. Three fixtures do not verify every RN
minor, native iOS, physical devices, historical Expo SDK or arbitrary client builders.

## Desktop behavior

Network provides a request table in the style of Chrome's Network panel (Name, Method, Status,
Type, Size, Time; no Initiator, see [the table plan](NETWORK-TABLE-PLAN.md)) and shared responsive
list/detail pane, URL/method filter, a request type control (`All | Fetch/XHR | Image`, with
counts over all listed rows), an Oldest first / Newest first toggle (oldest
first is the default and follows the newest request), Pause/Resume view, and Clear network
history. Requests to the Metro the app loaded its bundle from (`bundleOrigin`) are not listed,
except its `/assets/` paths: React Native's developer tools send them (LogBox's `/symbolicate`),
not the app. Beside an open detail the table keeps only Name and Status. With no app selected, or
a stopped app without requests, the empty state says so and offers Connect; a stopped app's
requests stay listed under a one-line note. The desktop does not show the image library coverage
entries or the unmatched library load count (owner decision, 2026-12-06); `networkRows` still
returns them. Fetch/XHR means transport `fetch` or `xhr` (an image fetched
with `fetch` stays in it); Image is `isImageRow`; a row can be in both. Size is the response
body size when known (text bodies), else the bytes a native collector counted, else `-`; it is
what the app read, not the wire size, and is written in Chrome's units (powers of 1000, `kB`).

Cell values follow Chrome. Name is the last path segment with the query, cut with an ellipsis (the
host for an empty path, the first 20 characters of a `data:` URL); the whole URL is the tooltip.
Status is the number, or `(failed)`, `(timed out)`, `(canceled)`, `(interrupted)`, `(pending)` or
`(disconnected)`, with the reason as tooltip. A failed request carries the platform's message when
the app reported one (end event `error`, at most 512 characters): React Native's XMLHttpRequest
puts it in `responseText` (`Unable to resolve host "…"`), a rejected `fetch` gives its message
(`Network request failed`) and OkHttp gives the exception message. The detail shows it under the
failure sentence, and a request without a response opens on its Request tab.

The detail shows the whole address with its scheme (`https://host/path`; the query on its own
line) and the facts Duration, Time (`HH:MM:SS.mmm`) and Captured by: `JavaScript fetch`,
`JavaScript XHR` or `Native (OkHttp)`, the layer that reported the request, not the network
protocol (the HTTP version of a native request is its Protocol fact). Type is `fetch` or `xhr` for a request the app's
JavaScript made, and for a native request the image format (`png`, `webp`) or the MIME subtype
(`json`). Size reads `(disk cache)` for an answer from the HTTP cache. Time is whole milliseconds
under a second, then `1.04 s`, then minutes; a request still running reads `Pending`. A failed
request, or one with a 4xx or 5xx status, has its name drawn in the error colour.

An image row's detail adds a facts block above the Response and Request tabs: format, natural
size, animation and alpha when known, file size, decoded memory (the library's measurement, or
an estimate of width x height x 4 bytes, labelled as one), Shown at and the oversize ratio when
an image library reported the target size, library, how the HTTP cache served it, the cache
policy from the response headers, protocol, redirects, time to headers and time to last byte.
Each number says what it measures; unknown values read Unavailable, never zero. The Body area
says "Binary image, not shown": BKB shows no image preview or thumbnail, and the full URL in
the header is there for curl. Above the toolbar, one line per detected image library
(from the coverage entries that name Fresco, Glide, Coil or Picasso) and the count of library
reports that matched no request are shown when there are any. Pause freezes only the view; application capture continues.
Clear removes only the selected runtime's Network requests and preserves coverage,
Console, Native Logs and other runtimes. History remains in bounded temporary
agent memory and expires/evicts with the existing event buffer. There is no export
or persistence across restarts. At most the newest 200 requests are considered;
the first 50 filter matches are displayed with a refinement hint.

Disconnected runtimes retain read-only history; pending records are labeled
Disconnected. Evicted start events are labeled partial. Changes of project, Metro,
device or runtime clear stale details. All-runtime views remain reserved for logs.
Native view identity is verified by the existing connection/binding mechanism;
Network does not guess a device from a runtime's display name.

## Verification

`pnpm test:network-desktop` drives actual Electron with paired SDK connections and
controlled HTTP servers: JSON POST, HTTP 503, connection failure, redirect, preserved
stream bodies, two projects, simultaneous runtimes in one project, Metro/device
filters, disconnection, independent clear, pause, both themes and 200% zoom.
`BKB_ANDROID_SERIAL=... pnpm test:network-native <fixture>` reuses the three approved
fixtures and checks the automatic JavaScript capture (RN 0.70 and Expo 58 verified; the native
layer is covered by `pnpm test:release-noop` and the duplicate rule's unit tests).
`BKB_ANDROID_SERIAL=... node scripts/network-images-probe.mjs <fixture>` runs the image path
without Electron: a headless agent, the fixture's Metro and an image server drive an installed
debug build, and `node scripts/network-images-report.mjs <events.json>` prints what
`networkRows` makes of the received events. Evidence and limits are recorded in
`compatibility/network-inspector-verification.json` and, for images,
`compatibility/network-images-verification.json`.
