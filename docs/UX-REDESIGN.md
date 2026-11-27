# UX redesign plan

Status: owner-approved on 2026-11-21 ([decision 0004](decisions/0004-ux-redesign.md)).
Phase 0 is done: [DESIGN.md](../DESIGN.md), [DESKTOP-DX.md](DESKTOP-DX.md),
[ELEMENT-INSPECTOR.md](ELEMENT-INSPECTOR.md) and [PREVIEW.md](PREVIEW.md) are revised.
Phases 1 to 9 are tracked as BKB-099 to BKB-107 in [TODO.md](../TODO.md) and
[IMPLEMENTATION.md](IMPLEMENTATION.md#ux-redesign-pass). Nothing beyond the brand
assets and window title is implemented yet.

## Why

Observed on 2026-11-21 with the current build, the RN 0.70 fixture and an Android
emulator. Screenshots: `.bkb-local/evidence/ux-review-2026-11-21/` (local only).

- Each tool replaces the whole workspace. Inspecting an element and reading its logs
  means switching destinations and losing the inspector view.
- Element inspection takes four steps (Preview, Inspect element, Capture inspection
  frame, click). The frame is a static screenshot that expires after 15 seconds. The
  selected element is not outlined, the device image is too small to read and the
  hierarchy is a row of chips rather than a tree.
- At 1440 x 900, about 395 px (44%) sits above the first Console row. A one-line log
  event takes about 71 px, so six events fit on screen. At 960 x 640 an opened log
  detail shows only its Back button above the fold.
- Setup instructions, retention policy and capability caveats occupy the primary
  surface of almost every tool. A setup banner ("Register reload: ...") repeats on
  every page.
- Connecting an app needs six manual steps: edit `bkb.local.json`, add SDK code, add
  inspector code with a root ref, run `adb reverse` for two ports, reset the Metro
  cache and pick the right runtime from a list that keeps disconnected entries.
- Several views show two to four pink primary buttons at once. Start, Pause and Stop
  preview are all visible while preview runs. Disabled buttons use a dashed border
  that reads as a secondary style.

The Sticker theme amplifies the density problem through its recipes (48 px pill
controls, 24 px gutters, hard shadows), but the main causes are layout, copy volume
and connection setup. All four are addressed below.

## Principles

1. **Content owns the screen.** A tool's dataset or device view gets at least 75% of
   the workspace height at 1440 x 900 when populated.
2. **One line of chrome per job.** A tool header is one row: title, filters, actions.
   No descriptive subtitle under the title.
3. **Setup lives in Setup.** Installation, integration and capability explanations
   appear in the Setup view or behind an info control, never as standing page text.
4. **One primary action per view.** Other actions use secondary, ghost or a semantic
   variant that matches the action's meaning.
5. **Cross-links over navigation.** Anything shown in one tool that has a home in
   another tool links there with the right filter already applied.

## 1. Visual direction: Graphite

A Vercel-inspired, quiet workbench. It is not a copy of Vercel's product UI.

Design Read: a React Native debugging workbench, neutral graphite surfaces, warm
off-white paper instead of pure white, one signature accent for inspection.
Dials: ENERGY 1 / RHYTHM 2 / MOTION 1.

Identity motif (keeps it from becoming a sterile default): the **inspect box**. BKB
pink (`#D3036A`, kept from the current brand) is used only for the thing being
inspected: the element outline on the device, the selected tree node marker, the
row a cross-link jumped to, and keyboard focus. Nothing else is pink.

### Brand assets

Created 2026-11-21 in `assets/brand/`. Monochrome; the mark is an inspector
selection frame around a terminal prompt (`>_`), the two core workflows.

- `app-icon.svg`, `app-icon-1024.png`, `app-icon.icns`: macOS app icon, graphite
  tile `#171717` with an off-white `#F7F7F5` mark. The development build sets it as
  the Dock icon.
- `mark.svg`: the mark alone, `currentColor`.
- `logo-dark.svg`, `logo-light.svg`: mark plus geometric BKB wordmark drawn as
  strokes (no font dependency), for light and dark backgrounds.

The window title is "Dev Tools". The in-app header still uses the Sticker wordmark
until phase 1 replaces it with `logo-*.svg`.

### Colour tokens

Pure white `#FFFFFF` is not used anywhere, including raised panels.

| Role                         | Light     | Dark      |
| ---------------------------- | --------- | --------- |
| Canvas                       | `#F7F7F5` | `#0E0E0F` |
| Surface (panes, tables)      | `#FBFBFA` | `#161618` |
| Subtle fill (hover, sidebar) | `#EFEFEC` | `#1E1E21` |
| Border                       | `#E4E4E1` | `#2A2A2D` |
| Strong border (inputs)       | `#C9C9C5` | `#3A3A3E` |
| Text                         | `#171717` | `#EDEDED` |
| Secondary text               | `#525252` | `#A1A1A1` |
| Muted text                   | `#6B6B6B` | `#8A8A8A` |
| Inspect accent / focus       | `#D3036A` | `#FF6BB0` |
| Success text                 | `#15803D` | `#4ADE80` |
| Warning text                 | `#C2410C` | `#FBBF24` |
| Danger text                  | `#C62828` | `#F87171` |
| Info text                    | `#1D4ED8` | `#60A5FA` |

Calculated contrast (WCAG ratio, not yet a rendered check): text 16.7, secondary 7.3,
muted 4.97 on canvas and 4.63 on subtle fill; off-white on success/danger/info fills
4.84 / 5.43 / 6.47; dark muted on surface 5.23; pink accent on light canvas 4.91.

### Button variants

| Variant   | Use                             | Light fill / text                                                           |
| --------- | ------------------------------- | --------------------------------------------------------------------------- |
| Primary   | The one main action of a view   | `#171717` / `#F7F7F5`                                                       |
| Secondary | Ordinary actions                | surface + strong border / text                                              |
| Ghost     | Toolbar and row actions         | transparent / text, subtle fill on hover                                    |
| Success   | Connect, Start capture, Verify  | `#15803D` / `#FBFBFA`                                                       |
| Danger    | Disconnect, Stop, Clear history | outlined `#C62828` text and border; filled `#C62828` / `#FBFBFA` on hover   |
| Info      | Open setup guide, Learn why     | `#1D4ED8` / `#FBFBFA`; usually the ghost-info form                          |
| Toggle    | Pause/Resume, Inspect on/off    | secondary with `aria-pressed`, pressed state uses subtle fill + text weight |

Disabled is one treatment for every variant: 45% opacity, no border style change,
plus a tooltip with the reason. Start/Stop pairs become one toggle or one button whose
label and variant follow the current state.

### Type, shape and density

- Fonts: Geist Sans for UI (`assets/fonts/Geist-Variable.woff2` is already in the
  repository but not registered in `fonts.css`), existing Geist Mono
  for logs, values, paths and code. Bowlby One SC and Sofia Sans are retired.
- The 14 px minimum stays. UI 14/20, mono 14/20, view title 16/24 semibold.
- Controls: 32 px in toolbars and filter bars, 36 px default, 40 px in dialogs.
  Radius 6 px controls, 8 px popovers and dialogs, 0 px adjoining panes.
- Single-line data rows: 32 px. Multiline rows grow with content.
- Shadow only on popovers, menus and dialogs. No hard offset shadows, die-cut edges,
  gradients or glows.
- Status uses text plus colour, never colour alone (existing rule).

## 2. Workbench layout

```
+--------------------------------------------------------------------------------+
| BKB  [Project > Device > App runtime  v]   (Refresh)            (status) (Setup) |  44 px
+----+-----------------------------------------------------+---------------------+
| ic | Tool header: title  [search] [filters]  [actions]   | Device dock         |
| on |-----------------------------------------------------| live mirror +       |
|    | tool content (list | detail)                        | inspect overlay     |
| ra |                                                     |---------------------|
| il |                                                     | Component tree      |
|    |-----------------------------------------------------| props / style /     |
|    | Drawer: [Console] [Network] [Re-renders]  (resize)  | source              |
+----+-----------------------------------------------------+---------------------+
```

- **Context switcher.** One control shows `Project > Device > App runtime` with short
  labels. It opens a popover with the three lists. Runtime IDs move to a tooltip.
  Replaces the 108 px toolbar of three labelled selects.
- **Sidebar.** Icon rail with labels on hover and an expand toggle. Groups:
  Inspect (Inspector), Logs (Console, Native Logs), Runtime data (Network, Storage,
  Images, Re-renders), Build (Assets, Bundle Analysis). Setup and Preferences sit at
  the bottom. Tools without a connected integration stay reachable and show a small
  "not set up" marker with the reason in a tooltip.
- **Device dock.** Persistent right pane, resizable and collapsible, available from
  every tool. Holds the live mirror and the inspector (section 3).
- **Drawer.** Bottom pane with Console, Network and Re-renders tabs, toggled with a
  shortcut. Lets the inspector and logs stay visible together.
- **Status bar.** 24 px: connection state, event drop count, capture state.
- **Keyboard.** Cmd+1..9 for tools; Cmd+J selects Interact and Cmd+K selects Inspect in the
  device panel, and Esc leaves Inspect. The command palette opens from its header button.
- **Narrow windows.** Below 1200 px the dock becomes an overlay sheet; below 960 px
  the drawer becomes a tab of the main area. Existing Back/focus restoration stays.

## 3. Live inspector

Goal: the device view behaves like browser DevTools element picking. No capture
frame step, no visible expiry.

### Modes

- **Interact** (default): the mirror is live and clicks, scrolls, drags and typing go
  to the device.
- **Inspect** (`I` or the inspect toggle): hovering the mirror outlines the component
  under the pointer with the pink inspect box, its name and size. Click selects it
  and fills the tree and props. Middle click (or the configured gesture) opens the
  source in the editor. Esc returns to Interact.
- Hovering a tree node outlines that node on the mirror. Selecting a node scrolls the
  tree and keeps the outline.
- Optional on-device highlight reuses the existing native render overlay, so the
  outline is also visible on the physical screen.

### Inspector panel

- Collapsible component tree with full ancestry, host views dimmed, source
  `file:line` shown as a link on each node that has one.
- Props and style as key/value rows with copy, layout box (size, margin, padding)
  when measured.
- Cross-links: "Search logs for <file>" opens Console with a `file:` search;
  "Re-renders of this component" opens Re-renders filtered to the instance.

### Technical plan

The desktop talks to one BKB device-stream interface (frames, input, orientation).
Each target type has its own backend behind it:

| Target                     | Frames and input                                                                                                           | Notes                                                                                                                                                                                                                                                      |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Android Emulator           | Emulator gRPC (`EmulatorController`: screenshot stream, touch, mouse, key, text)                                           | Official. Port and token come from the emulator's discovery file. Seen on the development machine: emulator 36.3.10 exposes `grpc.port` with token and JWT auth. No device agent.                                                                          |
| Physical Android           | Device agent run through `adb` with `app_process` (MediaCodec H.264 frames, input injection), connected with `adb forward` | Phones have no gRPC endpoint. Decision: ship the scrcpy server jar (Apache 2.0) inside BKB as this agent and push it automatically; BKB keeps its own protocol on the desktop side. A custom agent would mean maintaining hidden Android APIs per version. |
| Physical Android, no agent | `adb exec-out screenrecord --output-format=h264` plus `adb shell input`                                                    | Fallback only: recordings are time-limited and restarted, each input spawns a shell command, so drags and typing feel slow.                                                                                                                                |
| iOS Simulator              | ScreenCaptureKit window capture plus simulator HID input (the approach idb uses)                                           | Spike. No gRPC endpoint exists.                                                                                                                                                                                                                            |
| Physical iOS               | Not supported                                                                                                              | Unchanged.                                                                                                                                                                                                                                                 |

Hit testing is the same for every backend: the SDK inspector's `inspectAt(x, y)`
returns component and geometry, throttled to at most 20 calls per second. A geometry
version from the SDK triggers a new hit test after layout changes instead of an error.

Order: Emulator gRPC first (official, no agent), then physical Android, then iOS
Simulator. The existing screenshot preview remains the fallback when streaming is
unavailable, with its limitation stated once in the dock.
Latency and frame-rate targets are set after the spike measures them on the three
fixtures; no performance claim is made before that.

This reverses the current "no input forwarding" boundary in ELEMENT-INSPECTOR.md and
PREVIEW.md. Input reaches only the bound device; ownership checks stay as they are.

## 4. Console and log presentation

Goal: reading logs feels like a terminal (one dense stream, keyboard-driven, tail
follows) while structure that a terminal cannot show stays visible. Console and
Native Logs share the same stream component.

### Row

```
 ERR  15:42:07.913  JS     Failed to load orders            OrdersScreen.tsx:42
 x3   15:42:08.001  SDK    sqlite  Query complete  { rows: 12, ms: 4 }
 WRN  15:42:09.120  Metro  Bundling slow: 2.1 s
 INF  15:42:09.400  SDK    span  Load orders  412 ms  (started 15:42:08.988)
```

- One line per event at 28 px, Geist Mono 14 px. Long messages wrap only when the
  row is expanded.
- Fixed columns: level, time, source, optional channel, message, source link on the
  right. Columns align across rows.
- Level is a short text badge (ERR, WRN, INF, DBG) with semantic colour. Error and
  warning rows also get a light tinted background, so they are visible while
  scrolling without relying on colour alone.
- Time is absolute by default; a toggle switches to time since the previous event.
- Source link (`file:line`) opens the editor through the existing source navigation.

### Inline structure

- Objects show a one-line preview (`{ rows: 12, ms: 4 }`) and expand in place into a
  key/value tree. The side detail pane is kept only for very large payloads.
- Tables render as a small inline table under the row.
- Spans show their duration on the end row with a link to the start row.
- Errors show the first symbolicated frame inline; the full stack expands below with
  clickable frames.
- Metro output keeps its ANSI colours and code frames.
- Consecutive events with the same level, source and text collapse into one row
  with a count (`x3`). Expanding shows each event; events are never merged in storage.
- A thin divider marks gaps longer than 5 seconds.

### Filtering and navigation

- One filter field with tokens and autocomplete: `level:error source:metro
channel:sqlite file:OrdersScreen` plus free text. Active tokens show as removable
  chips. Quick filters: Errors, Warnings, Current file (from the inspector).
- Matches are highlighted; Enter and Shift+Enter move between matches.
- Tail follows new events while the view is at the bottom. When scrolled up, a
  "12 new" button jumps back down; the view never moves on its own.
- Keyboard: `/` filter, Up/Down or `j`/`k` move, Right/Enter expand, Left collapse,
  `o` open source, `c` copy event, Space pause or resume the view.
- Mouse selection across rows copies plain text, like a terminal.
- Preference: log surface follows the theme, or always dark.

## 5. Connection and setup

Target: open the app, it appears in BKB, inspect works. Multi-project support stays,
with identity carried automatically instead of by hand.

1. **Connect project** registers the folder and detects app identifiers (Android
   `applicationId`, iOS bundle ID, Expo `app.json`). It writes `bkb.local.json` with
   the real app ID and offers to add it to `.gitignore` when it is not ignored.
2. **One SDK entry.** `import '@bkbdev/core/auto'` as the first line of `index.js` creates
   the logger, inspector (root found automatically through the renderer), reload
   callback and opt-in console capture from `bkb.local.json`. The manual APIs stay for
   apps that want control.
3. **Metro helper (optional).** `withBkb(metroConfig)` resolves the config file and
   reports the Metro endpoint, so Metro association does not need a separate attach.
4. **Automatic port forwarding.** When an Android device is selected, BKB runs
   `adb reverse` for its SDK port and the project's Metro port, and removes the
   mappings it created when the device or project is released.
5. **Automatic selection.** The header shows Project and Device only. The runtime
   follows that pair automatically, including after app reloads, and an App selector
   appears only when the pair has more than one live app runtime. If a project has one connected runtime it is selected.
   Reconnects of the same app on the same device replace the old entry instead of
   adding a disconnected row. Device binding is verified automatically when the SDK
   challenge is unambiguous; manual verification remains for ambiguous cases.
6. **Setup view** (replaces Connections). A checklist, one line per item, one action
   per item, details collapsed:

   | Item    | Done when                                      | Action when not done            |
   | ------- | ---------------------------------------------- | ------------------------------- |
   | Project | folder registered                              | Choose folder                   |
   | SDK     | `@bkbdev/core` found in the app's dependencies | Copy install command            |
   | Config  | `bkb.local.json` valid for this project        | Write config                    |
   | App     | runtime connected                              | Show the one-line entry snippet |
   | Device  | bound to the runtime                           | Verify                          |
   | Metro   | endpoint known                                 | Attach                          |

   Optional integrations (Network, Images, Storage, Re-renders) are listed below with
   a status and a copyable snippet. LAN pairing moves under Advanced.

A CLI (`npx bkb init`) that performs steps 1 and 2 from the terminal is a later option.

## 6. Copy budget

- Tool header: title only. Context is in the context switcher.
- Retention and capture policy: an info button in the header opens a popover.
- Empty state: one sentence saying why it is empty, one action, and a "Setup guide"
  link when the cause is missing setup.
- Errors: a human sentence, then a disclosure with the raw command or stack. Example:
  "Could not find the app process on the emulator." with details
  `adb -s emulator-5554 shell pidof com.bkbhermes` collapsed.
- No standing caveat paragraphs. A limitation is shown where it blocks an action.

Strings observed that move or go away:

| Current                                                                      | Change                                    |
| ---------------------------------------------------------------------------- | ----------------------------------------- |
| "Register reload: () => DevSettings.reload() ..." banner on every page       | Setup item; Refresh tooltip when disabled |
| Console retention sentence (about 200 characters) under the title            | Info popover                              |
| "Periodic screen capture from the selected device." and other subtitles      | Remove                                    |
| Four inspector instruction paragraphs                                        | Shortcut hints in tooltips                |
| Native Logs SDK challenge paragraph                                          | Setup device item details                 |
| Network, Images, Storage, Re-renders setup paragraphs in empty states        | One sentence and Setup guide link         |
| "The live element-inspector panel remains under development." in Preferences | Remove (outdated)                         |

## 7. Other issues found

- Disconnected runtimes accumulate in the App / runtime list after each reload.
- Runtime labels show internal IDs (`mwq48ko2`); device labels are truncated.
- Console rows have no columns and no visual level distinction.
- Pause/Clear controls sit in different places per tool.
- Raw commands appear in user-facing errors.
- The status bar spends 48 px on two short facts.
- The preview image is shown at a small fixed size with empty space beside it.

## 8. Distribution: download and run

Owner requirement: download the `.dmg`, open BKB, start working. The only app-side
step is installing the SDK. Live preview and inspector transport choices are
delegated to the implementer and settled here.

### Inside the app bundle

- Electron app with the agent (already runs in an Electron utility process, so no
  Node.js installation is needed).
- macOS helper binaries, built and signed with the app (the existing `darwin-process`
  helper is the precedent): iOS Simulator frame capture and input.
- scrcpy server jar for physical Android, with its licence notice.
- App icon from `assets/brand/app-icon.icns`.

### Found on the machine, never installed by BKB

| Tool                  | Why it is already there           | Discovery                                                                                |
| --------------------- | --------------------------------- | ---------------------------------------------------------------------------------------- |
| `adb`                 | Any Android development setup     | `ANDROID_HOME`, `ANDROID_SDK_ROOT`, `~/Library/Android/sdk`, Homebrew paths, then `PATH` |
| Android Emulator gRPC | Emulator 30+ starts it by default | `running/pid_*.ini` discovery files (port and token)                                     |
| `xcrun simctl`        | Xcode, required for any iOS work  | `xcode-select -p`                                                                        |

A `.dmg`-launched app does not inherit the shell `PATH` (launchd gives
`/usr/bin:/bin:/usr/sbin:/sbin`). BKB-107 appends the discovered Android SDK locations
at startup; see [DISTRIBUTION.md](DISTRIBUTION.md). `adb` is not
bundled because the Android SDK licence restricts redistribution.

### One-time macOS prompts

- Screen Recording permission, only when iOS Simulator live preview is first used.
- No prompt for Android: frames come over `adb` or emulator gRPC.

### App side

- `npm install --save-dev @bkbdev/core` (the package needs publishing; today it is a
  local `.tgz`) and `import '@bkbdev/core/auto'` as the first line of `index.js`.
- Apps that need the native inspector module (iOS) rebuild their development client
  once after installing. Expo uses the existing config plugin path; Expo Go stays
  unsupported.
- No Metro, Babel or Gradle edits for the basic flow. `withBkb` stays optional.

### First run

BKB opens on Setup when no project is registered. The checklist from section 5 is
the whole onboarding. Each missing tool shows one line with the fix (for example
"adb not found. Install Android platform-tools or set ANDROID_HOME").

## 9. Phases

Each phase ends with Electron screenshots at 1440 x 900, 1280 x 800 and 960 x 640,
both themes, 200% zoom, keyboard pass and the antislop Delivery Gate.

| Phase | Scope                                                                                                                     | Depends on |
| ----- | ------------------------------------------------------------------------------------------------------------------------- | ---------- |
| 0     | Owner decisions recorded; DESIGN.md, DESKTOP-DX.md, ELEMENT-INSPECTOR.md, PREVIEW.md revised                              | none       |
| 1     | Graphite tokens, Geist Sans, Button variants, dense control and row recipes, migrate existing primitives                  | 0          |
| 2     | Shell: context switcher, grouped icon rail, status bar, drawer, dock container, command palette                           | 1          |
| 3     | Copy budget pass across all views; Setup checklist replaces Connections                                                   | 2          |
| 4     | Log stream: dense rows, inline structure, token filter, tail follow, keyboard; Console and Native Logs migrated           | 1          |
| 5     | Connection automation: config writing, `@bkbdev/core/auto`, adb reverse ownership, auto selection, runtime de-duplication | 0          |
| 6     | Device stream spike: Emulator gRPC frames and input, hover hit-test latency on the three fixtures                         | 0          |
| 7     | Live inspector in the dock on the Emulator, tree/props panel, cross-links to Console and Re-renders                       | 2, 6       |
| 8     | Physical Android backend (bundled scrcpy server), then iOS Simulator backend after its spike                              | 7          |
| 9     | Distribution: signed and notarized `.dmg`, tool discovery, bundled helpers, first-run Setup                               | 0          |

Phases 5, 6 and 9 can run in parallel with 1 to 4.

## Recorded decisions

All approved by the owner on 2026-11-21:

1. Replace Sticker with Graphite (DESIGN.md records Sticker as reconfirmed on 2026-11-19).
2. Bundle Geist Sans and retire Sofia Sans and Bowlby One SC.
3. Allow 32/36 px controls in place of the 48 px default.
4. Allow input forwarding to the bound device.
5. Decided 2026-11-21: the owner provides the Apple Developer ID for signing and
   notarizing the `.dmg`. Phase 9 reads the identity and notarization credentials
   from the owner's environment; none are stored in the repository.
6. Let Connect project write `bkb.local.json` and offer the `.gitignore` entry.
7. Rename Connections to Setup.
