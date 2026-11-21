# Event routing and temporary retention

BKB-024 applies to Console and Native Logs. Captured events remain in the agent's
memory for the running session. No history export, event files, database or
cross-restart recovery is provided. Workspace preferences and explicitly imported
build inputs are separate configuration/artifacts, not captured event history.

## Ownership and routing

The agent accepts an event only when its workspace/logical project and current
registered target/runtime agree. SDK ownership comes from authenticated pairing;
Metro output and native collectors retain their own verified/configured origins.
Changing UI selection never rewrites event ownership. A new runtime cannot publish
through an obsolete runtime identity. Socket-generation checks remain at ingestion.

Event keys use a tuple of workspace, target, runtime and event ID. Colons in IDs
cannot create key collisions. SDK sequences also provide a bounded replay window:
for up to 2,048 recently active streams, a sequence already processed is ignored.
Clear does not reset that window. Idle stream markers expire after 30 minutes;
this is in-memory suppression, not a durable exactly-once delivery guarantee.
Native/runtime logs keep event-ID deduplication while retained, without assuming
that their sequence values increase.

## Retention policy

| Limit                                           | Value                |
| ----------------------------------------------- | -------------------- |
| One sanitized serialized event                  | 64 KiB               |
| One workspace, Console and Native Logs combined | 1,000 events / 2 MiB |
| All workspaces combined                         | 5,000 events / 8 MiB |
| Event age from agent receipt                    | 30 minutes           |

The oldest events in the affected workspace are evicted first when its quota is
reached. The global limit then evicts the oldest remaining events if necessary.
A busy workspace therefore has its own quota, while the shared limit still applies.
Limits measure serialized UTF-8 content; they do not claim an exact JavaScript heap
allocation bound. Entry count also bounds metadata overhead. Oversized events are
rejected rather than silently truncated into apparently complete events.

Expiry uses a monotonic agent clock, independent of device timestamps. It runs
before ingestion and snapshots; no background expiry timer is required. Snapshots
include all retained events, eliminating the previous silent 1,000-event global
snapshot cutoff. The desktop virtualizes the list.

The workspace retention note shows retained, evicted, expired and oversized counts
across both log layers. Loss counts are cumulative for that workspace registration;
Clear removes selected events without erasing those counts. Removing a workspace
purges its history, counters and replay markers. The existing footer's dropped count
is cumulative for the agent session and includes quota eviction, expiry and oversized
rejection. SDK-side queue loss and native dropped-line counters remain separate.
An SDK ACK confirms batch processing, not durable storage or exemption from quotas.

## Clear and Pause

Clear applies to workspace, layer, target, device and (for Console) Metro scope,
before text/channel/source/level filters. Server-level Metro output retains its
existing device-independent behavior when All runtimes is selected. Native Logs
Clear does not clear Console, and clearing one project does not clear another.

Pause stops new events entering the displayed view. Expired, evicted or cleared
events still disappear from that paused view on the next snapshot; Pause does not
pin extra history beyond the agent's retention policy. Changing context resets
Pause. Clear also resets the current selection and Pause state. Active collectors
continue capturing after Clear.

## Redaction and artifact boundaries

Redaction runs before buffer accounting and before snapshots/Copy. Nested sensitive
keys, including API keys and credentials, are replaced; tag names use the same
sensitive-key pattern. Credential-looking text, Bearer/Basic credentials and JWT-like
strings are removed. HTTP URL user information is removed and recognized sensitive
query values are redacted. Event names and channels receive text redaction as well.
Nesting is bounded. This heuristic is not a general secret detector: arbitrary
unlabelled strings, source code and identifiers may still contain private data.
Applications should avoid logging secrets in the first place.

Existing asset ownership remains enforced by its own registries: workspace token/root,
Metro inventory generation, artifact snapshot/build identity and authorized file
provenance. Source/preview requests revalidate ownership and file changes. Workspace
removal cancels jobs and removes retained reports; temporary generated build outputs
are cleaned by the worker lifecycle. Event Clear does not delete build inputs or
reset Assets/Bundle Analysis, Images or Storage. Their bounded tool-specific state
and explicit reset operations remain independent.

## Verification

Store tests cover workspace/global count and byte limits, receive-time expiry,
scoped Clear, replay after Clear, invalid routing, oversized events, removal and an
empty new session. Existing asset/probe contracts verify wrong-workspace ownership,
late worker results, cancellation and owned-directory cleanup.

The collectors Electron smoke verifies retention counts, sanitized Copy, paused
Clear, filters/table/span behavior, keyboard controls, light/dark themes, 14px text,
select geometry and 200% zoom. No new fixture or native-device run is needed for
this agent/desktop-only change.
