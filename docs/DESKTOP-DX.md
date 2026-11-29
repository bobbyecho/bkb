# Desktop experience alignment

Status: owner-approved product direction, 2026-11-19. Implementation tasks remain
open unless explicitly verified in [TODO.md](../TODO.md).

Buoy Desktop is the reference for installation effort, inspection workflows and
information organization. System/Light/Dark preferences and the 14px minimum stay.

## Revision 2026-11-21

[Decision 0004](decisions/0004-ux-redesign.md) revises this document. Where the two
conflict, [UX-REDESIGN.md](UX-REDESIGN.md) and [DESIGN.md](../DESIGN.md) win:

- Theme: Graphite replaces Hallmark Sticker. Fonts: Geist Sans and Geist Mono.
  Window title "Dev Tools"; the header shows the BKB logo.
- Layout: the header becomes one context switcher; the sidebar becomes a grouped
  icon rail; a persistent device dock and a bottom Console/Network/Re-renders drawer
  are available from every tool. The list/detail and narrow Back rules below stay.
- Console: terminal-like stream with inline structure and a token filter.
- Inspector: live device mirror with Interact and Inspect modes and hover outline;
  input is forwarded to the bound device only. The capture-frame flow is retired
  once the live inspector is delivered.
- Connection: Connections becomes Setup, a checklist. Connect project writes
  `bkb.config.json`, the SDK offers one auto entry import, BKB manages `adb reverse`
  and selects a single connected runtime automatically.
- Menus (2026-11-29): Setup is split by scope. Project (Overview: readiness checklist and
  the danger zone; Config: `bkb.config.json` as a form, LAN pairing, the decision on a changed
  file) follows the project select. Workspace (Projects: every project with its Metro and the
  Metro servers without a project; Preferences: one page, no tabs) does not. There is no
  Devices or Connection page: the device select in the header lists devices, and each tool
  shows its own coverage. A red dot on Config marks a file that is invalid or waits for a
  decision.
- Copy: no descriptive subtitles or standing setup paragraphs on tool surfaces.

Everything else in this document, including ownership, scope, retention and
exclusions, still applies.

## Reference and evidence boundary

The observation covered Buoy's public desktop showcase, its interactive sample-data
Images list/detail flow and official tool documentation. It did not include running
the downloaded desktop binary against a live app. Reference behavior is a product
input, not proof that BKB has implemented it or that its capture hooks work on every
RN version. Buoy already documents device switching; BKB's target adds explicit
workspace/project and multi-Metro ownership plus element-to-editor source navigation.

- [Buoy Desktop](https://buoy.gg/buoy/latest/docs/desktop)
- [Assets](https://buoy.gg/buoy/latest/docs/tools/assets)
- [Images](https://buoy.gg/buoy/latest/docs/tools/images)
- [Storage](https://buoy.gg/buoy/latest/docs/tools/storage)
- [Re-renders](https://buoy.gg/buoy/latest/docs/tools/highlight-updates)

## Current baseline and required changes

| Area                        | Recorded scoped delivery                                                                             | Remaining boundary                                                                                     |
| --------------------------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Workspace and app selection | Guided setup, selectors, identity/capability registry and Android/selected-Simulator process binding | BKB-017 adds recorded physical Android binding/log proof; wider platform coverage stays explicit       |
| Layout                      | Shared list/detail panes, narrow Back and focus/scroll restoration                                   | Global release accessibility checks remain held S11 work                                               |
| Console                     | JS/Metro/custom SDK sources, filters, structured table/span details and scoped Clear                 | Actual runtime/collector coverage remains version-specific                                             |
| Native Logs                 | Android emulator and RN 0.70/iOS 18.5 Simulator paths                                                | Physical Android passes on the recorded phone; physical iOS is unsupported                             |
| Refresh                     | Visible scoped action and configurable shortcut, exact-runtime reload and selected-Metro broadcast   | A broadcast does not confirm completion in every client                                                |
| Assets                      | Visual Asset Explorer and separate Bundle Analysis                                                   | Graph/runtime/artifact bases stay distinct; unsupported artifact formats remain explicit               |
| Images                      | Automatic application-JSX RN/Expo capture, explicit wrappers and callback diagnostics                | Dynamic/dependency paths retain their limited fallback                                                 |
| Storage                     | Scoped providers, key search, bounded on-demand values and read-only UI                              | No storage mutation or predefined custom-log adapters                                                  |
| Re-renders                  | Observer, native overlay and desktop workbench with three-fixture Android acceptance                 | Platform/geometry limits remain in the acceptance record                                               |
| Inspector                   | Preview, renderer inspection and configured source navigation; BKB-014/016 reconciled to S5 proof    | Native-view props/legacy ancestry limits; physical-device and wider iOS combinations remain unverified |

Original S7/S8 baseline completion did not itself close the alignment pass;
BKB-089 through BKB-098 provide that subsequent scoped delivery. Preserve both sets
of evidence without claiming app-wide automatic coverage from the application-JSX
subset. [S2 reconciliation](S2-RECONCILIATION.md) links the BKB-017 phone proof and its limits.
S11 is held pending explicit owner instruction.

## Desktop layout and daily workflow

The normal workflow is connect project, choose the intended app, open a tool,
identify an interesting row and inspect its details without losing list position.

- Header: BKB, Workspace/Project, Metro, Device and App / runtime context controls,
  with a concise connection action. Use meaningful labels for duplicate app names
  and worktrees. Expose unbound/disconnected states instead of guessing ownership.
- Sidebar: tools grouped by actual work. Only implemented destinations are enabled.
  Any count/status belongs to the selected context and names its unit/retention scope.
  Do not add decorative counters or placeholders for future tools.
- Tool toolbar: title, search, relevant filters, capture status and the tool's actual
  actions. Installation/configuration belongs in a guided setup or connection view,
  rather than occupying the primary inspection surface after setup is complete.
- Main content: list/table on the left and details on the right on wide windows,
  with an accessible resizable divider. Selection must not require scrolling below
  the entire dataset to see the chosen item. Preserve search, selection and scroll
  per workspace/tool while the selected record still exists.
- Narrow/enlarged layout: switch between list and detail with an explicit Back
  action, restoring list position and focus. Do not compress controls or text below
  the existing minimum to retain two columns.
- Use the current shared primitives and one shared list/detail composition with real
  migrated consumers. Spacing, control geometry and focus remain primitive-owned.

A disappearing runtime or evicted record gets an unavailable state. It must not
silently select a different app or show another context's record under the old title.
Changing UI context never changes an event's stored owner or a command's destination.

## Asset Explorer and Bundle Analysis

**Asset Explorer** is the primary Assets workflow. It answers which image/font/media
files are known to this project, which are large or duplicated, and which variants
are available. **Bundle Analysis** keeps the S7 workflow for build-size contributors,
modules/packages, compression and compatible artifact comparisons.

Owner clarification: Assets lists the selected bundle's assets. It automatically
collects the development Metro graph and measures authorized files. One registered
Metro can be selected implicitly; multiple endpoints require the global selector.
The main view contains the visual list, search/filter/order, details and Refresh.
Entry/platform overrides live in collapsed Bundle settings. Internal generations,
receipts, budgets and source-selection controls stay out of the normal workflow.

Bundle Analysis is an independent sidebar destination, not an Assets mode. Its
artifact inventory, build generation and comparisons remain intact for review after
the full feature set is delivered. Runtime SDK registries remain backend metadata
and are not presented as additional bundle-list sources.

Each record identifies its source/coverage, name/path, kind, known bytes with their
measurement basis, scale/platform variants, dimensions or font metadata when available,
and a safe preview where supported. Search and filter by kind; rank known sizes and
duplicate-content findings. Details retain source navigation and provenance.

Read asset bytes only through an authorized project/Metro/artifact path, with bounded
work and cancellation. Desktop preview must not fetch arbitrary device paths or
authenticated image URLs. Raster/font previews use existing validated resources;
SVG or other active formats need a safe rendering path or an unavailable state.

Runtime registration is not proof of visibility or use in every flow. Label missing
observation as **Not observed in this session** only when that coverage exists;
otherwise use Unknown. Never claim an asset is unused or safe to delete from an
unexercised session. Do not mix source-directory bytes, development graph bytes,
shipped artifact bytes and decoded-memory estimates into one total.

Asset Explorer can use a workspace/Metro without a selected device. Runtime
observation requires an explicit runtime; Bundle Analysis remains device-independent.
Opening a project does not execute arbitrary configuration or run a bundle build.

## Images setup and inspection

The preferred path installs an optional integration and adds one documented entry
registration. App developers should not need to replace every Image import in a
supported automatic path. RN Image/ImageBackground and Expo Image have separate
version/capability adapters; automatic support requires actual evidence.

Prove hook/import-order feasibility first. Preserve existing callbacks, callback
exceptions, refs, source selection, React/DevTools subscribers and Metro/Babel setup.
Avoid private render patches without a versioned adapter and verification. An early
registration failure must explain the required fix. If a generation cannot safely
support automatic observation, expose a limited capability and document the existing
wrapper fallback. Never advertise app-wide capture from a wrapped subset.

The SDK should present one understandable app/runtime context for normal setup.
Separate transports may be associated only through verified identity; matching app
names or Metro ports are insufficient. No duplicate app entries should be disguised
as device discovery. Optional image integration must not introduce React/native
dependencies into the generic logging entry or activate in production.

Images shows preview, source name, loading outcome, duration, known dimensions,
repeated-load count and actual cache/progress coverage in a scannable list. Details
show available source/load metadata and source navigation. Compare natural dimensions
with measured display dimensions and device pixel ratio only when both are known;
otherwise omit an oversized/upscaled verdict. A source declaration is not a layout
measurement, and RN Android normalized progress is not a byte count.

Improve preview availability using authorized existing/captured resources. Keep the
no-extra-authenticated-fetch rule. Explain unavailable previews without treating
manual per-image thumbnail submission as the preferred long-term setup.

## Console and Native Logs

The JS-facing destination is **Console**, renamed from **Logs** in BKB-089.
The completed product will combine JavaScript runtime, Metro/Expo bundler output and generic custom SDK
logs, with explicit Runtime, Metro and SDK source badges/filters. There is no separate
Metro Output destination. Metro events retain workspace/endpoint/process identity;
selecting an app must not fabricate runtime ownership for a bundler build error.

Native application output belongs to **Native Logs**, with platform labels **Logcat**
(Android) and **Unified Logging** (iOS). This is application/process-scoped output,
not a promise to capture the entire device. Native events do not enter Console.

The existing Console view receives supported attached runtime console events and generic
SDK log/channel/table/span events. It already has text/level filtering, pause-view,
JSON payload details and permitted copy. Source/channel controls, expandable data,
dedicated table/span presentation and scoped Clear are implemented. Explicit Metro
bundle output and verified Android native collection are implemented; other Simulator/RN combinations
remain unverified. See [Simulator binding](SIMULATOR-BINDING.md). See [collector coverage](CONSOLE-NATIVE.md).

Console's list includes timestamp, level, source, channel and message. Details expose
bounded/redacted payloads, table rows and correlated span start/end data, with source
navigation where available. A span duration is a user-authored SDK event, not a
profiler recording. Pausing the view does not stop capture or remove retention limits.
Deduplicate proven forwarding paths; identical text alone must not merge distinct events.

A custom channel such as sqlite or redux is provided by the app through the generic
SDK API. Naming/filtering these events does not create a predefined library adapter.
Console remains a log inspector; renaming it does not add arbitrary JS execution.

## Development Refresh

Provide a visible **Refresh** action beside the current development context, with
an accessible name/tooltip. Default shortcut: Cmd+R on macOS, Ctrl+R on Windows/Linux.
Preferences can change/reset it, detect conflicts with inspector bindings and suspend
execution while recording shortcuts. Windows/Linux defaults do not imply those
initial desktop packages have shipped. This is an app-window shortcut, not an OS-wide hotkey.

Refresh asks the selected Metro to reload its development app clients; it does not
reload the BKB Electron shell, restart Metro's process or clear Metro caches. Prefer
verified per-runtime reload when available. If the transport only supports a Metro
broadcast, label the action scope as all apps connected to that endpoint instead of
claiming it affects only the selected device. A JS reload may reset development app
state, so do not implement it as a polling or automatic retry loop.

Capture workspace/endpoint/runtime generation before dispatch. Never send to an
all-Metro selection, guess an unbound app's Metro, or fall back to another workspace.
When the destination/capability is unavailable, disable the action with a concrete
reason or ask the user to select an endpoint. Show pending/sent/error states; a sent
broadcast is not proof every device reloaded. Invalidate stale work, reject repeated
in-flight commands and verify a new runtime generation where observable.

## Other tools and differentiators

- Logging tools use the layer boundaries above: Console for Runtime/Metro/SDK and
  Native Logs for application-native output, using the common inspection layout.
- Network: use a request list with status/method/endpoint/time/known size and details
  for headers, query, request/response data and errors. Capture coverage stays explicit.
- Storage: list providers/namespaces and keys, then read selected values on demand
  into raw/JSON details. Refresh and copy permitted visible data. No edit/delete/store
  clearing is introduced by adopting Buoy as a reference.
- Re-renders: flash a box for observed committed re-renders, rank component instances
  by count and inspect supported prop/state/hook before/after values. Distinguish
  evidenced causes from possible parent influence and unknowns. No profiler recording.
- Element inspector: select the actual app element and open its original file/line
  in the configured external editor. Default middle click, remapping, keyboard and a
  visible action remain equivalent. Unresolved source mappings stay unavailable;
  never open a similarly named file from another workspace.

## Execution and acceptance gate

Before S9, complete the alignment pass in [IMPLEMENTATION.md](IMPLEMENTATION.md):
connection/setup ownership, shared layout, visual asset inventory, automatic Images
feasibility/integration and the corresponding visible workflows. Continue unresolved
S3-S6 collectors/inspection according to their existing prerequisites. Storage and
Re-renders then adopt the same experience rather than growing separate UI patterns.

Acceptance demonstrates a real app workflow, not just a schema or synthetic screenshot:
setup/reconnect, workspace/Metro/device switching, list selection/details/back/focus,
asset preview/provenance, image callback/ref preservation, no duplicate loads, bounded
retention, stale-result rejection and original configuration restoration. Use both
themes, current fonts, at least 14px text, narrow windows and 200% zoom.

Keep exactly the RN 0.70, latest pinned Expo/current RN and RN 0.62 fixtures. The RN
target remains the continuous range from 0.62 onward; record supported/limited/unknown
coverage per adapter instead of inferring full-range support from three fixtures.

Buoy-only extras do not enter scope automatically: profiling, AI/MCP, cloud accounts,
production capture, request/image simulations, image re-encoding/cache mutation,
storage mutation, predefined custom-log adapters and diagnostic export remain excluded
or deferred under [PLAN.md](PLAN.md). Expo Go remains unsupported.
