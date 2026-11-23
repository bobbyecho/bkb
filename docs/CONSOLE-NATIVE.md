# Console, Metro output and Native Logs

Console contains JS runtime events, custom SDK logs and explicitly attached Metro
build output. Native Logs is a separate destination. Both use the selected workspace,
runtime and device; Console additionally respects the selected Metro endpoint.
Filters cover source, channel, level and text. Pause stops new events entering the view;
expired/evicted/cleared events still disappear.
Clear scope removes retained events in the current context and layer, regardless of
search filters. Copy is available for one selected event. No export is provided.
SDK tables have bounded column/row views; spans pair within one runtime generation.

See [event routing and retention](EVENT-RETENTION.md) for workspace/global quotas,
30-minute receive-time expiry, loss counts and redaction limits.

## JavaScript console fallback

[SDK console capture](SDK-LOGGING.md) provides an opt-in fallback for runtimes without
a usable CDP console stream. It appears in Console as Custom SDK / console-fallback.
Use one console collection path per runtime; unrelated connections are not merged
by text or app name. Normal CDP collection also reports uncaught runtime exceptions.

## Native process binding

Select one connected device and one SDK app/runtime, then use Verify device binding
in Connections or Verify and start native logs. The SDK app ID must be the actual
native package/bundle identifier. An unbound SDK runtime remains selectable so it can
be verified. A random challenge delivered through its authenticated SDK socket must
appear in the selected native process before logs are released. Names are never used
to infer ownership. Immutable event device/process/Metro origins survive later switches.

The guarded development adapter calls the existing RN `global.nativeLoggingHook`.
This is a private host capability, isolated behind `rn-native-log-v1`; it is not
installed or replaced. Missing hooks disable verification with a capability reason.
Challenge markers are excluded. Android ReactNativeJS entries are labelled platform
JS relay output in Native Logs; Console does not consume those OS entries.

Android uses adb Logcat scoped to PID, plus run-as application UID/executable,
process start ticks and device boot identity. Debuggable builds are required. Process
identity is checked each second, including while capture is stopped. Active capture
also challenges the SDK every two seconds: an unanswered challenge revokes the binding
after seven seconds (plus polling/tool latency). This covers native WebSockets that
survive a JS reload. Runtime loss detection has this bounded delay; native events
remain labelled with the original process/runtime context during that interval.
Starting again always performs fresh verification. Automatic PID following is absent.

Only one workspace can own a verified native process; unbind before transferring it.
Two active streams and two pending verifications are allowed, with eight retained
bindings. Buffers are bounded and dropped-line counts are visible. Stop halts capture;
Unbind removes the association. Device/process/runtime replacement requires reverify.

The iOS Simulator Unified Logging adapter is verified on the existing RN 0.70.15
Hermes/Paper fixture with iOS 18.5 and Xcode 16.4. It checks the installed executable,
current-user UID and microsecond process birth through the bundled public-libproc
helper, then proves the SDK nonce in the selected PID. JS reload, native restart,
rebind and Simulator shutdown are verified. Coverage remains limited to Unified
Logging, excluding stdout/stderr and private-value redaction. Physical iOS devices
remain unsupported. See [Simulator binding](SIMULATOR-BINDING.md).

Android emulator evidence covers RN 0.62.3, RN 0.70.15 and Expo 58/RN 0.88.1
development builds. BKB-017 additionally verifies native binding/logs on physical
OPPO CPH2239/Android 11 with RN 0.70.15, including reload/restart and host USB
transport-loss recovery. See [physical Android native proof](PHYSICAL-ANDROID-NATIVE.md);
this does not establish physical Preview/inspector/LAN or every phone/OS combination. Other iOS/RN combinations and every intermediate RN minor are
not inferred verified. Expo Go remains excluded.

## Explicit Metro output setup

Use `@bkb/core/metro-reporter` in the project's Metro config, after creating its
normal config. Preserve any existing enhanceMiddleware implementation:

```js
const createReporter = require('@bkb/core/metro-reporter');
const reporter = createReporter({
  root: __dirname,
  endpoint: 'http://127.0.0.1:8081',
  file: require('node:path').join(__dirname, '.bkb-local/metro.jsonl'),
});
const enhance = config.server && config.server.enhanceMiddleware;
config.server = {
  ...config.server,
  enhanceMiddleware(middleware, server) {
    return reporter.middleware(enhance ? enhance(middleware, server) : middleware);
  },
};
module.exports = config;
```

Create the output's parent directory first and ignore it in git. Restart Metro, then
attach that JSONL file to the matching registered endpoint in Connections. Each
reporter writes a root/endpoint/session header. Attachment starts at the file's end;
old events are not replayed. Restart/truncate/replacement requires reattachment.
The file association is explicit user configuration, not server-PID attestation.

The middleware observes GET .bundle build success/error responses without changing
bytes, callback arguments or return behavior. Error bodies are bounded. This works
with the public server middleware contract when Community CLI/Expo overrides the
reporter option. It does not capture every terminal line, .assets request, or forwarded
client JS log. A CLI that preserves config.reporter can alternatively delegate to
`reporter.update(event)`; preserve the original reporter through `delegate` and do not
compose both paths for the same build events. Output is limited to 8 MiB per session;
call reporter.close() when its owner shuts down. No terminal interception or upstream
source patches are used.

The collector checks registered workspace ownership, canonical root, endpoint and
reporter generation. Metro build output has its own internal bundler target and is
visible with All runtimes; it is not offered as an app/runtime for inspection. A device
filter does not pretend that a Metro build originated from a device. Selecting one
specific app/runtime excludes server-level build events.
