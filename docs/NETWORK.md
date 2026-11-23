# Network inspector

BKB-040 through BKB-043 provide an optional SDK collector and the Electron Network
workbench. Select a project, Metro binding, device and one app/runtime. Network uses
that exact runtime's authenticated SDK events; desktop selection never assigns the
origin of an incoming request.

## JavaScript setup

```ts
import { createLogger } from '@bkb/core';
import {
  installNetworkCapture,
  createNetworkReporter,
  javascriptCoverage,
} from '@bkb/core/network';

const logger = createLogger(configuration);
const reporter = createNetworkReporter(logger);
const capture = installNetworkCapture({
  enabled: __DEV__,
  onEvent: reporter.onEvent,
});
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

- URLs omit credentials, query and fragment, and are capped at 2,048 characters.
- Headers use at most 16 names, 128 characters per name and 256 per value. Credential
  fields such as Authorization, Cookie and API keys are redacted. Header previews
  are normalized summaries rather than raw wire headers.
- Request string bodies and already-materialized response text are limited to
  2 KiB in UTF-8. Larger bodies are omitted, without retaining a partial secret.
- JSON previews use the shared bounded serializer with sensitive-key redaction;
  plaintext credential patterns redact the entire preview. These are field/pattern
  rules, so application-specific sensitive paths or values can still remain.
- Binary, Blob, FormData, unknown bodies and response streams are explicitly omitted.
  The collector never clones, reads, locks or cancels application response streams.
  An RN polyfill's already-materialized string body can be previewed; unsupported
  representations display an omission reason. XHR text is observed only at load.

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

## Optional Android native HTTP

The package includes debug-only Java sources under `@bkb/core/network/android`:
`BKBNetworkPackage`, `BKBNetworkModule` and `BKBNetworkInterceptor`. This path is
verified with the RN 0.70.15 Android fixture's existing OkHttp client builder.
It requires a native rebuild and is not an automatic autolinked module.

1. Add that directory to the app's **debug** Java source set. For the usual
   `android/app` layout: `debug.java.srcDir("../../node_modules/@bkb/core/network/android")`.
2. Register `BKBNetworkPackage` only in debug. The RN 0.70 fixture demonstrates
   reflection from MainApplication so release source does not reference debug classes.
3. Add `new BKBNetworkInterceptor()` to the chosen OkHttp builder as an **application
   interceptor**. Compose the existing client configuration; do not replace another
   library's client builder callback. The fixture composes the existing Flipper callback.
4. Rebuild and select native mode in JavaScript:

```ts
import { NativeModules, DeviceEventEmitter } from 'react-native';
import { installAndroidNetworkCapture, createNetworkReporter } from '@bkb/core/network';

const reporter = createNetworkReporter(logger);
const capture = installAndroidNetworkCapture({
  enabled: __DEV__,
  bridge: NativeModules.BKBNetwork,
  subscribe(receive) {
    const subscription = DeviceEventEmitter.addListener('bkbNetwork', receive);
    return () => subscription.remove();
  },
  onEvent: reporter.onEvent,
});
reporter.reportCoverage(capture.coverage);
// Dispose when capture ends; the SDK also settles pending records as interrupted.
```

Choose either the global JavaScript collector or the native collector for a given
HTTP path. Native IDs are independent; cross-layer deduplication cannot safely be
inferred from URLs or timestamps. The native interceptor captures metadata at
headers, returns the original response/error and does not read headers or bodies.
It observes only clients configured by the app, not every HTTP library, image loader
or WebSocket. Bridge events are capped at 100 per second; rate limiting can produce
partial history. The JS native adapter tracks at most 128 requests and accepts
only paired start/end IDs. Native context invalidation stops the module's ownership.

Source-set exclusion keeps these helpers out of release builds. SDK production
guards separately disable installation. Native iOS HTTP, RN 0.62 native interception,
Fabric/TurboModule native integration and other clients remain unverified.

## Expo and API coverage

The Network coverage disclosure reports availability per API. The Connections
registry projects this as runtime-reported limited coverage, never full HTTP coverage.

| API                               | Execution evidence                                                                    |
| --------------------------------- | ------------------------------------------------------------------------------------- |
| Global fetch/XHR                  | Android RN 0.62.3/JSC, RN 0.70.15/Hermes and Expo 58.0.26/RN 0.88.1 development build |
| Configured Android OkHttp clients | RN 0.70.15 debug fixture; metadata-only mode                                          |
| Imported `expo/fetch`             | Unverified; not covered merely because global fetch works                             |
| Expo FileSystem, Expo Image       | Unverified; their native paths are not inferred from fetch/XHR                        |
| Native iOS/custom HTTP clients    | Unverified                                                                            |
| Expo Go                           | Unsupported                                                                           |

Missing/unknown bridge versions are unavailable. Cached references and APIs that
bypass global hooks remain explicit gaps. Three fixtures do not verify every RN
minor, native iOS, physical devices, historical Expo SDK or arbitrary client builders.

## Desktop behavior

Network provides a request table and shared responsive list/detail pane, URL/method
filter, HTTP error/failure filter, newest/slowest sorting, Pause/Resume view, and
Clear network history. Pause freezes only the view; application capture continues.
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
fixtures. Add `BKB_NETWORK_MODE=android` for the rebuilt RN 0.70 native path.
Evidence and limits are recorded in `compatibility/network-inspector-verification.json`.
