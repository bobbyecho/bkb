# Diagnostic protocol, version 1

Status: internal BKB-062 contracts and correlation checks are implemented under
`packages/protocol/src/diagnostics`. Images now implements its bounded provider registry, capture dispatch and callback
collectors. Storage now ships its read-only provider SDK and scoped dispatch through
`storage-workbench.ts`; see [Storage delivery](STORAGE.md). The earlier generic Storage
envelopes in this document remain internal design/test contracts, not a second public API.
The general runtime identity/capability projection is now delivered by BKB-020; see
[Identity registry](IDENTITY-REGISTRY.md). Re-renders dispatch and broader native
platform verification remain separate work. These definitions
are not a published SDK integration or evidence of RN/Expo feature compatibility.

Import schemas/types from `@bkb/protocol/diagnostics`. The read-only provider type
also has an isolated `@bkb/protocol/storage-provider` entry without Zod or browser
cancellation dependencies. A consumer passes TypeScript 3.8 with ES2015 libraries.
The logging SDK's protocol version, hello, events and log/table/span API are unchanged.
The SDK server accepts image replies/events and Storage results only for authenticated
registered providers. Their disposal and late-result handling remain tool-specific.
S7 now consumes the artifact scope/summary contracts through a bounded desktop job API
and workspace-owned registry. See [Assets delivery](ASSETS.md) and [Images delivery](IMAGES.md); general runtime SDK dispatch remains separate.
The legacy check compiles the provider interface through its source declaration;
it does not establish legacy resolution of the modern Zod entry or a published SDK API.

## Wire boundaries

`parseDiagnosticFrame` checks UTF-8 bytes before JSON/schema validation, reusing the
existing 262,144-byte frame and 32-level nesting bounds. All message and payload
objects are strict: unknown operations, versions, fields and scope variants fail.
Use this parser at future wire ingress; a direct schema parse does not apply frame
size/depth limits. Binary artifacts and complete stores never travel in a JSON frame.

Shared limits are 100 page entries/keys, 8,192 UTF-8 bytes per value preview, bounded
identifiers/reasons, safe nonnegative integer counts and a maximum 60-second request
lease. Limits apply together: a page of individually valid previews can still exceed
its frame budget and must be shortened with `truncated: true`.

`diagnosticsVersion: 1` is independent of the existing logging protocol version.
Deployed incompatible changes require a diagnostic version decision; do not silently
reinterpret units, ownership or count semantics. Capability availability advertises
actual coverage, not support inferred from an RN version number.

## Identity and authority

| Scope    | Required identity                                          | Lifetime                              |
| -------- | ---------------------------------------------------------- | ------------------------------------- |
| Runtime  | Logical project, workspace, target, runtime instance       | One registered runtime generation     |
| Artifact | Logical project, workspace, artifact ID, build ID, SHA-256 | One immutable registered artifact set |

The artifact digest identifies the registered set/manifest and its member hashes.
Its actual files, matching source map, build provenance and filesystem ownership
must be verified by the artifact registry/importer. A supplied digest is not that
verification. Assets commands require no device; cross-workspace comparisons fail.

Commands/replies carry request and capture IDs plus provider ID, provider instance
and provider version. Re-registering or disposing a provider invalidates its instance,
cursors and key references. Capability reports carry their own scope/provider and
observation time; they are not request responses.

These fields describe correlation. Authentication, workspace registration ownership,
capability authorization, active provider lookup and native binding verification must
happen in the agent before dispatch. A client-supplied device/app name is not evidence.
Overlay commands reference a `bindingId`; the future registry must resolve it to a
current verified device/app/process generation before any outline can be enabled.
An overlay in `off` mode needs no native binding claim.

## Capabilities

Each tool has its own coverage vocabulary. Status is `available`, `limited` or
`unavailable`, with a required reason. Unavailable coverage is empty; other coverage
is nonempty and distinct. An unavailable cause distinguishes `not-negotiated`,
`unsupported`, `disconnected`, `permission-denied` and `error`.

A missing registration starts as not negotiated, not unsupported. Available means
the listed coverage is available; it does not mean the whole planned tool exists.
RN Image and Expo Image can advertise separate providers. Storage native pagination,
consistent revision and cancellation are conditional capabilities, not assumptions.

## Requests, cancellation and events

1. The agent creates a bounded pending request using its own clock and copies the
   selected registered owner into it. UI selection is not read again for routing.
2. A reply must parse and pass `getDiagnosticReplyRejection` against that original
   request and its current state. The helper checks deadline, operation, all owner
   dimensions, capture/provider generation and operation-specific result shape.
3. On acceptance, the future dispatcher must atomically mark it settled before
   publishing the result. Duplicate/late replies then fail the pending-state check.
4. Cancellation uses the original request ID, operation, owner, provider and capture.
   Check `getDiagnosticRequestMismatch`, mark cancelled locally and stop subsequent
   work. A native read already in flight may finish; its result is discarded.
5. Runtime replacement, provider disposal and default context shutdown invalidate
   pending work. Do not move a result into the newly selected project/device.

The correlation helpers are pure. They do not allocate pending requests, authenticate
messages, run timers or maintain a dispatcher. Those stateful S3 integrations remain
open; schema validation alone cannot prevent replay or enforce a queue quota.

Images/Re-renders events retain the originating start request and capture identity.
`getDiagnosticEventRejection` checks active/stopped capture state, owner/provider and
current re-render baseline. A start-request deadline limits its acknowledgement,
not the duration of an active capture. Resetting the baseline rejects queued events
from the previous baseline without moving them into the new counters.

Event IDs and sequences support future per-capture deduplication/order checks.
Observation timestamps belong to the provider's wall clock and do not establish
cross-device ordering. Load settlement, replay protection, buffering, quotas and
cleanup still require collector/dispatcher state.

## Tool payloads

- Assets: analyze, bounded entry pages and comparison. Summaries distinguish bundle,
  source map and shipped assets. Approximate generated-range attribution requires a
  JS file-byte basis and an explicit unattributed remainder. Gzip/Brotli or Hermes
  totals cannot masquerade as that attribution. Comparisons require matching platform,
  build mode, format and measurement basis via `canCompareAssetMeasurements` plus
  registry validation of both artifacts. Entry paths are hints; source opening still
  needs canonical workspace-root checks. Import/generate orchestration is not shipped.
- Images: instance, source revision and load IDs separate reused views. Start/progress/
  finish events represent success, failure, incomplete or confirmed cancellation.
  Unsuccessful outcomes require reasons. Optional byte/cache/dimension/duration data
  stays absent when unknown; loaded bytes cannot exceed a known total. Providers must
  prove cancellation instead of inferring it from unmount. No thumbnail URL fetch is
  authorized by these contracts.
- Storage: only list-keys/read-values commands exist. Opaque key IDs keep requests
  independent of redacted display labels; the bridge maps them to provider-local raw
  keys within the provider instance. Results distinguish found/missing/unavailable.
  Replies reject unrequested/duplicate keys or incomplete non-truncated reads, and
  page results cannot exceed the request limit. No write/delete/clear command exists.
- Re-renders: committed mount/update events carry instance/baseline identity, separate
  mount/re-render counts, bounded changes and before/after previews. Mount events
  cannot increment the re-render count. Reference-only changes remain explicit.
  Parent attribution is possible, not a proven cause; unknown remains explicit.
  Outlines require binding references. No React/CPU/heap timing fields are accepted.

## Preview and redaction semantics

Values distinguish `available`, `truncated`, `redacted`, `unavailable` and `omitted`.
Captured previews are bounded text with a text/JSON/JavaScript-preview format;
JavaScript previews must preserve type distinctions, including undefined versus null.
Reference equality comes from the observer, not comparison of serialized strings.
Truncated JSON may be incomplete and must not be presented as a full JSON value.

Redacted/omitted/unavailable variants cannot carry hidden text. A provider/bridge must
snapshot at observation time, avoid getters/functions, redact before transport and
exclude redacted values from copy. The schema is not a secret detector and does not
authorize copying raw provider data. Keep errors bounded and redact them as well;
never echo untrusted frames or Zod input objects into ordinary logs.

## Verification and remaining work

Tests exercise all four command/reply paths, malformed/oversized frames, nesting,
privacy variants, capability coverage, cancellation/deadlines, runtime/provider/capture
changes, baseline reset, artifact ownership/measurement bases and read-only Storage
result correlation. A legacy compiler checks the provider interface independently.

No collector, image load, storage read, actual render count, on-device outline or
artifact analysis is claimed from these tests. S7 has delivered artifact import/analysis independently of native binding. Next:
implement runtime registry ownership, capability negotiation and stateful routing. Continue within the three approved fixture projects.

## S8 Images implementation boundary

Images negotiates optional versioned providers in the SDK hello without changing the
logging hello/events API. Agent-created commands use the existing diagnostic schemas
and correlation helpers. Pending acknowledgements, five-second deadlines/cancellation,
active captures, sequence gaps, scoped publication, bounded histories and cleanup are
implemented for Images. Application-level heartbeat identifies non-responsive JS
connections, including reloads whose native WebSocket remains alive.

Optional source locations and explicit small PNG thumbnail data extend image-start
payloads. They are bounded/validated and never authorize remote fetches or device-file
reads. These internal version-1 contracts have no previously published diagnostic
consumer compatibility claim. The public SDK images declarations remain isolated
from Zod and compile under TypeScript 3.8. UI source opening validates stored identity
and canonical project containment. This does not implement verified native device
binding, arbitrary runtime commands or Storage/Re-renders providers.
