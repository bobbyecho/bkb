# BKB implementation plan

Status: active roadmap revised on 2026-11-19, with S2 backlog reconciliation on
2026-11-21. S11 is not started and awaits explicit owner instruction. Profiling is excluded from delivery;
Assets, Images, Storage and Re-renders replace the former profiler stages. Refer to
[PLAN.md](PLAN.md) for the complete feature inventory and
[DEVELOPMENT-TOOLS.md](DEVELOPMENT-TOOLS.md) for the new contracts and acceptance gates.
Task IDs are tracked in [TODO.md](../TODO.md); retired IDs are not reassigned.

## 1. Current baseline and boundaries

S0/S1 and scoped S3-S10 delivery have recorded evidence. S3 includes identity and
capability registries, multi-Metro registration, pairing, routing, saved context and
verified Android/selected-Simulator process binding. Native Logs, Console, Preview,
inspector and Network have the coverage recorded by their completed tickets.
The desktop alignment pass, automatic Asset Explorer, retained Bundle Analysis,
automatic application-JSX Images and scoped Refresh are delivered within their
recorded limits. S9 Storage and S10 Re-renders have three-fixture Android acceptance.

[S2 reconciliation](S2-RECONCILIATION.md) closes BKB-014/016 using existing S5
execution records. BKB-017 now has physical Android binding/log evidence on
OPPO CPH2239/Android 11 with RN 0.70; see [the phone check](PHYSICAL-ANDROID-NATIVE.md).
Native iOS combinations beyond the recorded RN 0.70 Simulator path, physical-device
features and untested RN minors keep their explicit gaps. These limits do not reopen
all completed implementation tickets or establish universal compatibility.

The owner has put S11, including BKB-053, on hold until a new explicit instruction.
All S11 tickets remain unchecked. The separately authorized BKB-017 phone check
is complete; it does not authorize release hardening, packaging or S11 execution.

Keep the existing four-package Electron/agent/protocol/SDK monorepo, isolated fixture
installs and pinned toolchains. Extend optional modules when code needs them; no
empty integration packages. Engineering, TypeScript/native rules and DESIGN.md
continue to apply, including English content and the exact 80-line function limit.

Development fixtures remain RN 0.70, latest pinned Expo/current RN, and RN 0.62 only.
No additional fixture versions, historical Expo builds or profiling investigations
are scheduled. Existing profiling probes/results remain historical; BKB-061 removed
profiling from default native acceptance execution.
The generic SDK log/table/span contract is preserved.

## 2. Execution order

| Stage                       | Dependencies                                                | Active deliverable                                                                         |
| --------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Scope transition            | Owner's revised scope                                       | Retire profiling default probes/gates; preserve historical evidence and SDK contracts      |
| S0: Compatibility inventory | Existing requirements                                       | Three-fixture policy and explicit per-feature capability gaps                              |
| S1: Executable scaffold     | S0                                                          | Existing four-package baseline and engineering checks                                      |
| S2: Targeted feasibility    | S1                                                          | Existing logs/preview evidence; new focused diagnostics scenarios inside the same fixtures |
| S3: Connection foundation   | S2 identity evidence                                        | Complete identity/capability schemas, command routing and verified native binding          |
| S4: Console and Native Logs | S3                                                          | Native/JS/Metro/custom logs, bounded sessions and source launching                         |
| S5: Preview and inspector   | S3-S4                                                       | Live supported preview, component/source selection and configurable editor navigation      |
| S6: Network inspector       | S3-S4                                                       | Correlated bounded HTTP diagnostics with accurate coverage                                 |
| S7: Assets                  | S3 workspace/artifact ownership                             | Offline bundle/module/asset analysis and comparable snapshots                              |
| S8: Images                  | S3-S4; source support from S5; optional correlation from S6 | RN/Expo image lifecycle inspection                                                         |
| S9: Storage                 | Desktop alignment pass and S3-S4                            | Read-only provider/namespace/key/value inspection                                          |
| S10: Re-renders             | S3-S5 and proven React observer/overlay                     | On-device boxes, reason/value diffs and sorted instance counts                             |
| S11: Hardening and release  | All active feature gates                                    | Verified artifacts, accessibility, compatibility claims and packaging                      |

Work remains sequential, with independent foundations progressing when a capability
is unresolved. Assets can be developed without a running app/device after artifact
ownership is established. Its position in the roadmap does not make live preview
or a network collector a technical dependency.

### Desktop alignment pass

Stage numbers preserve the original backlog. The owner initially prioritized S9;
subsequent BKB-088 through BKB-098 and S10 records establish the later scoped
alignment/feature delivery. Storage's original exception did not itself close those
gates. S11 remains a separate, currently held stage.

| Order | Tasks                                         | Deliverable and exit gate                                                                                                                                        |
| ----- | --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R0    | BKB-088                                       | Approved plan/naming, retained theme and BKB-only header                                                                                                         |
| R1    | BKB-089, BKB-090 and relevant S3 tasks        | Shared list/detail composition and guided setup; context changes preserve ownership and make unavailable targets explicit                                        |
| R2    | BKB-091 through BKB-093                       | Visual Asset Explorer with bounded inventory/previews and explicit graph/runtime/artifact coverage; S7 remains Bundle Analysis                                   |
| R3    | BKB-094 through BKB-096                       | Prove RN/Expo automatic image registration by capability; ship visual diagnostics and an honest limited fallback                                                 |
| R4    | BKB-097/BKB-098 and relevant S4-S6 acceptance | Verify end-to-end setup/inspection and isolation in the three existing fixtures; apply Console/Native Logs naming, Metro source filtering and refresh boundaries |
| Held  | S11, starting at BKB-053                      | Await explicit owner instruction; no S11 execution is authorized by this reconciliation                                                                          |

### UX redesign pass

Owner-approved on 2026-11-21 ([decision 0004](decisions/0004-ux-redesign.md)). The
full plan and phase rationale are in [UX-REDESIGN.md](UX-REDESIGN.md). This pass is
separate from the S11 hold; the signed release `.dmg` stays BKB-058 under that hold.

| Order | Tasks   | Deliverable and exit gate                                                                                            | Depends on |
| ----- | ------- | -------------------------------------------------------------------------------------------------------------------- | ---------- |
| U0    | none    | Decisions recorded; DESIGN.md, DESKTOP-DX.md, ELEMENT-INSPECTOR.md and PREVIEW.md revised                            | none       |
| U1    | BKB-099 | Graphite tokens, Geist Sans, button variants, compact recipes; existing primitives migrated with rendered checks     | U0         |
| U2    | BKB-100 | Shell: context switcher, grouped icon rail, status bar, drawer and dock containers, command palette                  | U1         |
| U3    | BKB-101 | Copy budget across all views; Setup checklist replaces Connections                                                   | U2         |
| U4    | BKB-102 | Terminal-like log stream for Console and Native Logs                                                                 | U1         |
| U5    | BKB-103 | Connection automation: config writing, SDK auto entry, adb reverse ownership, auto selection, runtime de-duplication | U0         |
| U6    | BKB-104 | Device-stream spike on Android Emulator gRPC: frames, input, hover hit-test latency in the three fixtures            | U0         |
| U7    | BKB-105 | Live inspector in the dock on Android Emulator with tree/props and Console/Re-renders cross-links                    | U2, U6     |
| U8    | BKB-106 | Physical Android backend (bundled scrcpy server), then iOS Simulator backend after its spike                         | U7         |
| U9    | BKB-107 | Distribution prerequisites: tool discovery without shell PATH, bundled helper layout, first-run Setup                | U0         |

U4, U5, U6 and U9 can run in parallel with U1 to U3. Each order ends with Electron
screenshots at 1440/1280/960 widths, both themes, 200% zoom, a keyboard pass and the
antislop Delivery Gate.

BKB-017 records physical Android binding/log proof for the tested phone. Other platform/API gaps
remain attached to their recorded feature coverage; the scoped S3-S6 implementation
tickets are delivered. Native-dependent evidence still requires a verified target.

## 3. Scope transition and targeted feasibility

Completed: old profiler tasks are deferred, and BKB-061 removed React Profiler
callbacks and CPU/heap/native-memory/energy collection from default probes.
Relevant native process identity, logs and screenshot capture remain. Preserve
historical artifacts; their measurements are not evidence for the replacement tools.

Within the same three fixture projects, prove the smallest required integration for:

- Bundle/source-map/asset artifacts and Expo analysis inputs.
- RN Image and Expo Image event/callback behavior.
- AsyncStorage and project-defined read-only provider reads.
- React component work observation, before/after value access and native overlay bounds.

Record feature-specific limits. RN 0.62/JSC command transport and modern hook-state
inspection cannot be assumed from an existing SDK log connection. A blocked adapter
keeps its capability unavailable while independent work continues. No profiling
feasibility or physical energy hardware is required for this roadmap.

## 4. S3-S6: Existing debugger foundation

The requirements below describe the delivered scoped baseline. They do not schedule
a duplicate implementation pass. See the current ticket status and feature-specific
verification records for limits; BKB-017 now includes the scoped physical Android proof.

Finish explicit workspace/Metro/device/app/process/runtime identities, connection
generations, request authorization/cancellation and bounded in-memory event/session ownership. History is temporary, with Clear;
diagnostic export and cross-restart history storage are excluded.
Verify same-project worktrees, multiple endpoints/devices, late results, reload,
disconnect and PID reuse. Native commands need verified binding; a selected device
name alone is insufficient. SDK and Metro targets remain separate until proven linked.

Complete native/JS/Metro log collectors, the generic SDK, readable filtering/details,
redaction, retention and source-map/editor behavior. Preserve SDK production-disabled
behavior and old toolchain compatibility. Library-specific custom-log adapters stay deferred.

Implement supported live Android/iOS Simulator preview, Paper/Fabric selection,
source metadata and middle-click/remapped/keyboard/action navigation. Bind geometry
to the correct frame and runtime across scrolling, layout and rotation. Keep partial
preview capabilities explicit for devices without mirroring support.

Finish network capture with correct request identity, body ownership, duplicate
prevention, redaction, limits and conditional native-stack coverage. Images does not
assume native image traffic is visible through fetch/XHR.

Exit gates: events and commands cannot cross target context; native ownership is
verified; expected logs/requests and source locations match controlled fixture actions.
Full React profiling or a profiler frontend is not an inspector acceptance gate.

## 5. S7 baseline: Bundle Analysis

Delivered for the artifact scope; see [ASSETS.md](ASSETS.md) for usage, limits and
three-fixture evidence. BKB-091 through BKB-093 now extend the Assets destination
with automatic bundle-asset discovery and bounded source-file measurement. Bundle
Analysis has its own sidebar destination and is retained for later product review.

Implement artifact selection/import, provenance and capability checks first. Add
bundle totals, module/package attribution with uncertainty, referenced asset variants,
duplicate content hashes, searchable size ranking, details and source navigation.
Then add compatible snapshot comparison and explicit bundle generation.

Exit gate: actual artifact bytes are auditable; source-map mismatch and unattributed
bytes are visible; development/release/platform/bytecode/compression bases are not
mixed. The tool works without a device and never edits or removes assets.

## 6. S8 baseline: Images

Implemented automatic application-JSX capture, explicit-wrapper fallback, SDK setup
and visual diagnostics: [IMAGES.md](IMAGES.md). BKB-094 through BKB-096 are verified
in the three approved Android fixtures. Dynamic/dependency paths remain outside
automatic coverage; these results do not establish app-wide or full-range capture.
Images-specific evidence remains separate from the general S3 registry/binding
verification; the latter has its own completed tickets and platform limits.

Implement optional RN Image/ImageBackground and Expo Image development integrations,
then the lifecycle state machine and UI. Preserve callbacks, refs and app behavior.
Add actual duration/dimensions, repeated load counts, source navigation and conditional
byte/cache/progress details. Avoid extra image fetches solely for desktop thumbnails.

Exit gate: one source/load has one terminal outcome; errors, local/cache cases,
source switching, reused/unmounted views and missing native metadata are handled
honestly. Runtime switching and reload cannot merge load identities.

## 7. S9: Storage

Implement the read-only provider contract, explicit AsyncStorage integration and
validated key-list/value-read commands. Add namespace/key search, on-demand bounded
values, raw/JSON details and refresh/error states in the shared list/detail layout. Disclose provider enumeration
cost and best-effort snapshot semantics. No edits, deletes or clears are scheduled.

Exit gate: controlled values match the app, reads cannot write, sensitive values are
redacted before transport, and a stale request cannot read/display another target's
storage. Verify batching, missing keys, failures and concurrent app writes.

## 8. S10: Re-renders

BKB-079 through BKB-083 are delivered in the three approved Android fixtures.
See [observer/overlay setup](RENDERS.md) and [native acceptance](RENDERS-ACCEPTANCE.md)
for exact version/scenario coverage and remaining limits. S11/BKB-053 awaits the
owner's explicit instruction; S10 does not establish every RN minor, native iOS or
physical-device compatibility.

Prove the versioned observer before investing in the complete table. Count actual
committed component work, separate mounts and exclude memo bailouts/instrumentation.
Capture supported props/state/hooks/context diffs with bounded before/after snapshots,
reference-change labels, source metadata and explicit attribution confidence.

Implement the opt-in non-interactive on-device overlay host and geometry ownership.
Each observed committed re-render updates its box. Coalesce rapid visual updates
while retaining counts; support reduced-motion/non-flashing outlines and highlight
controls. Add descending instance counts, filtering, selection and baseline reset.

Exit gate: demonstrate the actual on-device box, expected reasons/value transitions,
parent/unknown distinction and sorted counts in controlled cases. Verify Strict Mode,
batching, memo/class/hooks/context/external stores, lists, layout/rotation, unmount,
reload and target switching. Counts-only or desktop-only highlight evidence does not
complete the requested feature. No duration/flamegraph/CPU/heap recorder is enabled.

## 9. S11: Hardening and release

Not started. The owner explicitly requires a new instruction before any S11 work,
including BKB-053. The requirements below remain a plan, not current authorization.

Keep the three-fixture limit. Untested RN minors/Expo workflows remain unverified;
do not add fixture versions automatically or advertise the entire target range as
verified. Run active-tool acceptance, bounded load/long-session tests, cleanup,
production isolation, IPC/process/source-root checks and artifact validation.

Verify all active views in both themes with offline fonts, minimum 14px text,
keyboard/focus, reduced motion, 960px width and enlarged text. Retain exact capture
scope in in-app history and capability diagnostics. Package the macOS app/SDK and required
optional integrations; prepare available signing/notarization without publishing
beyond authorization. No profiling gate remains in active release acceptance.

## 10. Estimates and ownership of the next step

The previous profiler milestone estimates and total calendar range are superseded.
Estimate the replacement tools after their targeted feasibility gates; do not infer
that replacing two stages with four tools has equal cost.

BKB-061/062, the scoped desktop alignment pass and S9/S10 have recorded delivery.
BKB-014/016 are reconciled to existing evidence; BKB-017 adds scoped physical
Android binding/log proof. Await the owner's next instruction, specifically before S11 or
BKB-053. No calendar estimate, broader compatibility claim or release readiness
follows from this documentation reconciliation.
