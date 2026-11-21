# Identity and capability registry, version 1

BKB-020 supplies the canonical registry projection in `AgentSnapshot.registry`.
The agent builds it from current workspace, target, provider and binding owners.
It is not a second mutable store or a new persistent history. Snapshot target
capabilities and Connections coverage use this same projection.

## Identity vocabulary

| Identity              | Meaning and evidence                                                                                                                                                        |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Project ID            | Configured logical project; multiple worktrees may share it.                                                                                                                |
| Workspace ID          | Saved registration for one canonical project root and pairing token.                                                                                                        |
| Metro ID              | Workspace and normalized endpoint ownership key. It identifies a configured endpoint, not an attested server process. Server instance identity remains null.                |
| Device ID             | ADB serial or Simulator UDID returned by discovery, with platform/status. Discovery is not proof of runtime ownership.                                                      |
| Target ID             | Existing SDK/CDP connection slot used by command routing.                                                                                                                   |
| Runtime ID            | Opaque key derived from workspace, target slot and runtime instance nonce. A replacement generation gets another key.                                                       |
| Application ID        | Connection-local declaration identity. It does not merge same-named apps or prove a native installation. Unknown CDP apps and bundler targets have no application identity. |
| Process generation ID | Opaque fingerprint of the proven device, native app ID, numeric OS PID and birth/boot identity. PID reuse changes the key; it is distinct from the numeric PID in logs.     |

The registry schemas expose distinct branded ProjectId, WorkspaceId, MetroId,
DeviceId, RuntimeId, ApplicationId and ProcessGenerationId types. Existing transport
strings and command scopes remain compatible; use the registry's typed identities
for new consumers. IDs are data, not capabilities or authorization tokens.

An app/runtime's Metro edge is either registered or unbound. Merely selecting a
Metro cannot create an edge. A native edge requires the current SDK peer/workspace,
connected device, matching application ID, binding and current native session for
that runtime generation. Losing those owners makes the registry edge unbound.
The native collector remains responsible for OS proof and its validation interval;
the registry does not claim a fresh OS probe on every snapshot.

Registry schema checks reject missing parents, cross-workspace Metro edges,
workspace/project mismatch, duplicate identity keys and inconsistent native device,
platform/application/status relationships. Pairing credentials are not included.
Historic log events retain their capture-time workspace/runtime/device/process/Metro
fields; reading this registry never relabels those events.

## Versions and optional metadata

Logging hello/batches continue using protocol version 1 and the existing bounded
JSON/event validators. SDK hello now advertises `capabilityVersion: 1` and may include
`runtimeMetadata`; these are additive fields, not a new logging transport. Old SDKs
can still connect, with a null registry capability version and unknown metadata.
Unsupported capability versions fail validation before target registration.

Metadata fields are platform, RN/React versions, engine, architecture, build and
workflow. They are SDK declarations, visibly labelled reported in Connections.
They do not grant capabilities or substitute for native binding, actual provider
registration or compatibility evidence. Unknown fields should be omitted. Declared
Expo Go handshakes are rejected; unknown metadata is not proof of a supported Expo
workflow. The support target remains the continuous RN range from 0.62 onward,
with actual adapter verification recorded separately.

## Capability reports

Each runtime/bundler entry has a complete report set: Console, Refresh, Images,
Storage, runtime asset registration, native binding, Native Logs, element inspector,
Network and Re-renders. Every report has available/limited/unavailable status, a
bounded reason and an explicit cause. Missing negotiation, absent registration,
unbound native ownership, disconnection, errors and unimplemented collectors are
kept distinct. No capability is inferred from an RN version or a matching app name.

Images and Storage use live provider generations; disposed providers cannot remain
available merely because they were in the initial hello. Runtime asset registration
similarly follows its live inventory owner. Refresh requires the current registered
reload peer and retains its consumed-generation state. Disconnected connections
report all runtime tools unavailable. A bundler-output connection exposes only its
Console capability and is not treated as an inspectable application.

Assets and Bundle Analysis are workspace-scoped capabilities. The primary Assets
inventory still comes from the selected Metro graph. It is separate from optional
SDK runtime asset registration. Bundle Analysis supports its implemented artifact
formats only; a report is not evidence that an artifact has already been loaded.
Native platform limits remain in [Console and Native Logs](CONSOLE-NATIVE.md).

Connections shows an aggregate workspace summary and expandable identity/capability
details for each application connection. The summary may describe different
connections; it never promises all tools belong to one app/device. Unknown metadata,
unbound relationships and limited coverage remain visible.

## Verification

Focused tests cover same-project worktrees, runtime replacement, native ownership
requirements, device loss, process birth changes, provider disposal, disconnected
capabilities, graph/version rejection and authenticated SDK metadata/event routing.
Unsupported SDK capability versions and declared Expo Go are rejected over real
local sockets. Existing SDK logging and event ownership remain intact.

`pnpm test:registry-desktop` covers version/metadata display, keyboard disclosure,
per-runtime capability tables and disconnect revocation. It checks both themes,
960/1440 widths, 14px minimum text, control contrast, shared select alignment and
200% zoom. `pnpm test:sdk` checks ES2015 output, disabled-runtime isolation, packed
installation and TS 3.8 declarations. No new native fixture or fresh iOS compatibility
claim is needed for this registry projection. BKB-022's RN 0.70/iOS 18.5 Simulator path is now verified; see
[Simulator binding](SIMULATOR-BINDING.md). Other combinations remain unverified. [Pairing](PAIRING.md),
[saved context](SAVED-CONTEXT.md) and the [automated routing matrix](ROUTING-VERIFICATION.md)
now cover the subsequent S3 lifecycle work within their recorded limits.
