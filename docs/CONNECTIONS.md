# Project and Metro connections

S3 now provides saved, workspace-scoped Metro registration with explicit reconnect,
independent runtime connections, endpoint ownership checks, and a Metro selector.
SDK capability states and verified Android device/application binding are now available.
See [Console and Native Logs](CONSOLE-NATIVE.md) for setup and platform limits.

## Project setup

Connecting an app takes two edits: add `['@bkbdev/core/babel']` to the Babel plugins and
`import '@bkbdev/core/register'` at the top of the entry file. BKB writes the pairing file
`bkb.config.json` in the project root when you add the project (an older `bkb.local.json`
is renamed, and Setup warns if git tracks the file). Connect then starts Metro, opens the
app on the selected device and binds the runtime by itself. The sections below cover
Metro registration and routing.

Connect builds and starts the project with Expo CLI or the React Native CLI, detected from the project itself ([rules](EXPO.md#3-project-discovery-and-connection-lifecycle)); the Metro page shows which.

`bkb.config.json` holds `projectId`, `token`, `app` (`id`, `name`) and `metro.port`. The
desktop SDK listener uses the fixed port 8347 (outside Metro's 8081-8120, React DevTools'
8097 and Expo's 19000-19002); the SDK derives `ws://127.0.0.1:8347` when the file has no
`connection.endpoint`. If 8347 is taken, the listener falls back to a saved random port and
the desktop writes `connection.endpoint` into the file. LAN setup always writes it. Whoever
creates the file first generates the token; adding a project adopts the file's `projectId`
and `token`. A file in the earlier shape (`enabled`, `connection.token`) is rewritten when
you connect the project.

`npx @bkbdev/cli init` (package `@bkbdev/cli`, Node 14 and later) does the project side from the
terminal: it writes the same file with the same shape, adds the Babel plugin and the register
import, and avoids Metro ports that other BKB projects hold. See
[METRO-CLI-CONFIG-PLAN](METRO-CLI-CONFIG-PLAN.md).

## Which Metro serves which device

In a development build the SDK reads the dev server script URL from React Native's
`SourceCode` module (`scriptURL`, or `getConstants().scriptURL`) and sends only its origin
(`scheme://host:port`, no path or query) as `bundleOrigin` in the hello message. A bundle
embedded in the app has none. The agent matches the origin to a Metro on this Mac by port
when the host is loopback (also what `adb reverse` reports), an Android emulator alias
(`10.0.2.2`, `10.0.3.2`) or an address of this Mac. The Metro page lists the matching
devices in the detail pane as "Devices" (for example `Pixel 9 Pro · Android 16`). An app
that reports no origin, or one that is not this Mac, appears under no Metro; an app whose
device BKB cannot identify is listed by app name with "(device not identified)". Debugger
pages that Metro itself lists are not used for this.

## Register and reconnect

Open **Workspace > Projects** and press **Scan ports**: BKB lists each running
bundler and a row can be used for a project. One workspace can retain several ports; several workspaces
can remain connected at once. A port is a configured endpoint, not proof of device
or application identity.

Registration is saved before discovery. If the bundler is offline, the error is
reported and its endpoint remains in the list. **Reconnect** retries that endpoint.
**Forget** removes its saved registration and disconnects only BKB's matching
connections; it does not stop Metro or erase previously collected events.

Saved endpoints use the existing private, atomic `projects.json` storage. Workspace
identity, logical project ID and pairing token survive a restart. A failed save
rolls back the proposed endpoint change before a network request is made.
Restoring configuration does not automatically claim a debugger connection. Use
Reconnect deliberately, particularly when another debugger may already be attached.

The current attachment boundary accepts loopback HTTP/HTTPS origins only.
`localhost`, IPv4 loopback, and IPv6 loopback at the same port share a conservative
ownership key. Requests preserve the explicitly selected transport origin: IPv4
and IPv6 may host different servers, so one must not be silently substituted. Credentials, non-root paths, queries, fragments, remote hosts and HTTP
redirects are rejected. Discovery response bytes are bounded before JSON parsing;
runtime descriptions and WebSocket frames also have limits. Remote Metro attachment is not provided. Temporary LAN SDK access is a separate
[scoped pairing session](PAIRING.md), with its own token and expiry.

An endpoint already saved by another workspace cannot be assigned again through
an alias. Forget its old registration before explicitly reassigning it. This
prevents one runtime being captured and relabeled under two projects. Configured
ownership still does not prove the server's actual filesystem root.

## View selection and routing

The toolbar shows Project, Metro, Device, and App / runtime. Metro appears when a
workspace has saved endpoints. Select an endpoint to filter the visible runtime
list and logs. **All Metros · logs** includes all sources in the selected workspace;
**No Metro binding** includes SDK runtimes for which no Metro link is proven.

SDK events are not assigned to a bundler by name, app ID, or current selection.
Device discovery remains separate from verified native binding. Selecting a
device or Metro does not reconfigure the app or change incoming event ownership.

Changing Metro resets the runtime selection. If the selected endpoint is forgotten,
its selection stays visibly **Unavailable** with an empty scoped view until the
user chooses another context. It does not silently broaden the view to another
bundler. Changing project restores that workspace’s saved Metro/device/runtime selection.
[Saved context](SAVED-CONTEXT.md) also preserves scoped Console/Native Logs filters
without restoring connections or binding evidence.

## Connection lifetime

Reconnect cancels the previous discovery and closes the matching debugger sockets.
Other endpoints stay attached. Async callbacks publish events only while their
socket still owns that runtime slot and the workspace is still registered. Late
discovery cannot recreate targets after removal or replacement.

Each debugger socket receives a new agent-side runtime generation. A reported
`Runtime.executionContextsCleared` also replaces that generation, keeping earlier
events' generation intact. This is not yet a universal runtime lifecycle adapter:
older engines with different reset notifications require separate handling. SDK
runtime nonces and Metro generations remain distinct until a verified binding exists.

For SDK transport reconnects, one socket owns each workspace/runtime slot. A valid
replacement handshake closes the previous socket. Old frames cannot publish after
replacement, and an old close callback cannot disconnect the replacement. Each handshake also gets a new connection generation. The
runtime nonce stays unchanged for a transport reconnect, retaining event deduplication.
Each batch also requires the exact workspace registration authenticated at handshake;
removing and recreating a workspace with the same identifier does not revive an old
connection's authorization.

## Identity evidence and device binding

| Identity        | Current evidence                                             | What it does not prove                          |
| --------------- | ------------------------------------------------------------ | ----------------------------------------------- |
| Logical project | Configured project ID                                        | Which worktree emitted an event                 |
| Workspace       | Canonical root, saved workspace ID and private pairing token | Actual native process ownership                 |
| Metro endpoint  | Explicit workspace registration and independent socket       | Device identity or the server's filesystem root |
| SDK app         | App ID/name supplied in an authenticated handshake           | OS-verified package/bundle ID or PID            |
| SDK runtime     | Workspace, runtime nonce and current owning socket           | Its Metro or physical device                    |
| Device          | ADB serial or Simulator UDID returned by discovery           | Which app/runtime belongs to it                 |

All SDK targets remain unbound to Metro/device unless binding is separately proven.
The toolbar filters views; its active selection supplies no evidence and cannot
assign incoming events to a device. The native collector now verifies a chosen serial,
package, PID, UID, process start ticks and boot identity through an SDK nonce observed
in the selected OS process. It stamps the proven origin on new events and expires
active capture when runtime challenges stop. The RN 0.70/iOS 18.5 Simulator path now has live process/log/lifecycle evidence;
see [Simulator binding](SIMULATOR-BINDING.md). Other combinations remain unverified.

## Validation and next work

Real HTTP/WebSocket tests cover two servers with identical page IDs, same-project
worktrees, matching Origin headers, alias ownership conflicts, reconnect, context
reset, one-endpoint disconnect, cancellation, late responses after removal, offline
storage/reload, failed saves, bounded discovery and redirect rejection.
SDK tests additionally cover identical runtime nonces across worktrees, duplicate
socket replacement, old close callbacks and workspace re-registration.

Electron smoke checks exercise offline registration, Reconnect/Forget, selector
filtering, a retained unavailable selection, reload persistence, themes, local fonts
and 14px minimum text at 960px. Evidence includes
`.bkb-local/evidence/multi-metro-connections.png` and `desktop-smoke.json`.

The version-1 identity/capability registry is delivered. See
[registry contracts](IDENTITY-REGISTRY.md). S3 still requires broader platform evidence.
Android/Simulator binding, SDK reconnect policy, temporary LAN pairing, bounded
retention and saved context are implemented within their documented limits. The
[automated routing matrix](ROUTING-VERIFICATION.md) verifies workspace/device
isolation and race handling. Broader RN/OS and simultaneous physical-device
networking evidence remain separate compatibility work.

## Canonical capability display

Connections now reads the version-1 agent registry for both workspace summaries and
per-runtime details. Expand Identity and tool capabilities on an app connection to
see its runtime key, declared app ID, handshake version, reported environment and
current native ownership. Missing metadata stays unknown; dependency versions and
names never establish a device, process or Metro link.

Capability reports follow current provider/runtime generations. Disconnect or
provider disposal makes affected tools unavailable, with a reason. Workspace Assets
and Bundle Analysis stay separate from optional runtime asset registration. See
[Identity registry](IDENTITY-REGISTRY.md) for evidence and remaining limits.
