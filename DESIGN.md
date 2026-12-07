# BKB visual design: Graphite

Status: owner-approved direction on 2026-11-21 ([decision 0004](docs/decisions/0004-ux-redesign.md)).
BKB-099 implements the tokens, fonts, logo and button variants in the renderer; the
workbench layout (section 7) and log stream (section 8) arrive with BKB-100 and
BKB-102. Sticker evidence in [VALIDATION.md](docs/VALIDATION.md) is historical.
The full redesign plan, observations and phases are in [UX-REDESIGN.md](docs/UX-REDESIGN.md).

## 1. Direction

Design Read: a React Native debugging workbench. Neutral graphite surfaces, warm
off-white paper instead of pure white, dense technical content, one signature accent.
Theme: Graphite, Vercel-inspired, not a copy of any Vercel product screen.
Dials: ENERGY 1 / RHYTHM 2 / MOTION 1.

Identity motif: the **inspect box**. BKB pink marks only the thing being inspected:
the element outline on the device, the selected tree node, the row a cross-link
jumped to, and keyboard focus. Nothing else is pink.

Content owns the screen. A populated tool gives its dataset or device view at least
75% of the workspace height at 1440 x 900. Setup, policy and capability text lives
in Setup or behind an info control, not on the primary surface.

The window title is "Dev Tools". On macOS the header is also the title bar (the window
buttons sit inset at its start); it shows the BKB logo from `assets/brand/` (the inspector mark, flat; the metal finish is only for the app icon, see [assets/brand/README.md](assets/brand/README.md)).
Console contains Runtime/Metro/SDK sources; Native Logs is separate. No Metro Output
destination. Refresh reloads selected development app/Metro clients, never BKB's
renderer.

All geometry stays axis-aligned. No gradients, glows, hard offset shadows, die-cut
edges, texture, decorative illustrations or nested card stacks. One exception (owner request,
2026-12-07): the "agent stopped" screen shows a small line drawing of an unplugged connector,
drawn with the icon stroke in the secondary text colour and the gap in the danger colour, through
`EmptyState`'s `art` slot; no other screen has an illustration. Captured app images
and inspected assets keep their actual colours and proportions.

Profiling and user-facing diagnostic export remain excluded. History is temporary
and bounded. See [the active feature plan](docs/PLAN.md).

## 2. Typography and font delivery

| Role                                   | Family     | Weight    | Size / line height |
| -------------------------------------- | ---------- | --------- | ------------------ |
| View title                             | Geist Sans | 600       | 16px / 24px        |
| Section title                          | Geist Sans | 600       | 14px / 20px        |
| Body, controls, labels, tabs, metadata | Geist Sans | 400 / 500 | 14px / 20px        |
| Logs, keys/values, paths, bytes, code  | Geist Mono | 400 / 500 | 14px / 20px        |

Minimum BKB-authored text is 14 CSS px everywhere, including placeholders, hints,
errors, tooltips, menus, badges and chart labels. Never shrink type to fit. Let
containers grow, wrap or change pane arrangement. Captured device pixels are not
BKB-authored text. Use tabular numerals for counts, timestamps, durations and bytes.
Sentence case; no tracked uppercase labels except the three-letter log level badges.

Bundled local assets: `assets/fonts/Geist-Variable.woff2` (present, to be registered
in `fonts.css`) and the existing Geist Mono variable font. No runtime font CDN.
Fallbacks: `ui-sans-serif, system-ui, sans-serif` and `SFMono-Regular, Consolas,
monospace`. Set `font-synthesis: none`. All colour and font-family declarations belong
in the root/theme token blocks; no component declares its own family.

## 3. Colour, surface and motion tokens

Pure white `#FFFFFF` is not used anywhere. One root block and one dark override;
System mode selects the same Light/Dark tokens.

| Role                         | Light                 | Dark                  |
| ---------------------------- | --------------------- | --------------------- |
| Canvas                       | `#F7F7F5`             | `#0E0E0F`             |
| Surface (panes, tables)      | `#FBFBFA`             | `#161618`             |
| Subtle fill (hover, sidebar) | `#EFEFEC`             | `#1E1E21`             |
| Border                       | `#E4E4E1`             | `#2A2A2D`             |
| Strong border (inputs)       | `#C9C9C5`             | `#3A3A3E`             |
| Text                         | `#171717`             | `#EDEDED`             |
| Secondary text               | `#525252`             | `#A1A1A1`             |
| Muted text                   | `#6B6B6B`             | `#8A8A8A`             |
| Inspect accent / focus       | `#D3036A`             | `#FF6BB0`             |
| Success text                 | `#15803D`             | `#4ADE80`             |
| Warning text                 | `#C2410C`             | `#FBBF24`             |
| Danger text                  | `#C62828`             | `#F87171`             |
| Info text                    | `#1D4ED8`             | `#60A5FA`             |
| Primary fill / text          | `#171717` / `#F7F7F5` | `#EDEDED` / `#0E0E0F` |
| Success fill / text          | `#15803D` / `#FBFBFA` | same                  |
| Danger fill / text           | `#C62828` / `#FBFBFA` | same                  |
| Info fill / text             | `#1D4ED8` / `#FBFBFA` | same                  |

Calculated contrast (not yet a rendered check): text 16.7:1, secondary 7.3:1, muted
4.97:1 on canvas and 4.63:1 on subtle fill; text on success/danger/info fills
4.84 / 5.43 / 6.47; dark muted on surface 5.23; light accent on canvas 4.91. Rendered
checks are part of BKB-099 acceptance.

Selected rows use the subtle fill plus a 2px accent bar inside the row's leading cell
border allocation and a font-weight change, so selection never relies on colour
alone. Error and warning log rows use a light tint of their semantic colour plus a
text badge.

Radius: controls 6px, popovers/dialogs 8px, small tags 4px, adjoining panes 0px.
Shadow only on popovers, menus and dialogs: `0 4px 16px rgb(0 0 0 / 0.12)` light,
`0 4px 16px rgb(0 0 0 / 0.5)` dark. Draw shared dividers once.

Focus appears instantly: 2px accent outline with 2px offset, never clipped. Control
state changes are instant, without colour transitions, so theme switches and hover
feedback never show intermediate colours. No hover movement, page reveal, animated
row insertion or continuous pulse. Respect reduced motion. Re-render outlines remain
functional feedback with explicit controls and a non-flashing alternative.

## 4. Spacing system and ownership

Use one 4px-based scale: `0, 4, 8, 12, 16, 20, 24, 32, 40, 48` CSS px, mapped to
named tokens in the shared token stylesheet. Components reference tokens, not literals.

| Relationship                                  | Spacing |
| --------------------------------------------- | ------- |
| Icon to label / small related values          | 8px     |
| Field label to control; control to hint/error | 4px     |
| Buttons in one action group                   | 8px     |
| Fields or peer controls in one form group     | 12px    |
| Content clusters inside one panel body        | 16px    |
| Panel and tool header inline inset            | 16px    |
| Independent sections in one settings view     | 32px    |
| Data cell inline inset                        | 12px    |
| Nested object/tree indentation                | 16px    |

A region has one spacing owner. The shell owns pane placement; ToolHeader owns its
inset; PanelBody owns body inset; Field owns label/control/hint spacing; ActionGroup
owns button gaps. Children have no independent outer margin. Use an explicit flush
body variant for tables/streams, not negative margins. Reset browser margins in the
base layer. Prefer flex/grid `gap`; never mix margins and gap for one relationship.
Use logical properties and `min-width: 0` for shrinking content.

No per-screen literal padding, margin nudge, empty spacer, negative margin or magic
`calc()`. A necessary exception needs a named token/variant, a documented reason and
regression coverage. Fix the primitive recipe instead of patching call sites.

## 5. Component recipes

`box-sizing: border-box` everywhere. Sizes include borders. Controls in a shared row
have the same outer height, line height and text centre. Use minimum sizes so text
can grow at 200% zoom.

| Recipe           | Geometry                                                                         |
| ---------------- | -------------------------------------------------------------------------------- |
| Compact control  | 32px minimum height; toolbars, filter bars, tool headers                         |
| Default control  | 36px minimum height; forms and panels                                            |
| Dialog control   | 40px minimum height                                                              |
| Control inset    | 12px inline, derived block padding; 1px border                                   |
| IconButton       | Square at the selected control size; accessible name and tooltip                 |
| Field            | Stacked label/control/hint; 4px gaps                                             |
| ToolHeader       | One row, 56px minimum: title, filter field, filters, actions; wraps below 1200px |
| Log row          | 36px single line; Geist Mono; expands in place for structure                     |
| Data row         | 36px single line; shared column grid; 12px cell inset                            |
| Menu/list option | 32px minimum; grows when content wraps                                           |
| Dialog           | At most 640px wide; 24px inset                                                   |
| Badge            | 14px/20px text; 6px inline and 0px block inset; text plus colour                 |

### Button variants

| Variant   | Use                                                                 |
| --------- | ------------------------------------------------------------------- |
| Primary   | The single main action of a view                                    |
| Secondary | Ordinary actions                                                    |
| Ghost     | Toolbar and row actions                                             |
| Success   | Connect, start capture, verify (filled)                             |
| Danger    | Disconnect, stop, forget, clear history (outlined; filled on hover) |
| Info      | Open setup guide, explain a limitation (outlined)                   |
| Toggle    | Pause/Resume, Inspect on/off; `aria-pressed`                        |

Implemented in `ui/Button.tsx`: primary, secondary, success, danger, info, ghost,
navigation and image, plus the `aria-pressed` toggle state. Info is used by the
Setup guide links in empty states. One primary per view. Disabled is one treatment
for every variant: 45% opacity; border style does not change; a tooltip states the
reason where the owning view knows it (Refresh today). Start/Stop pairs are one
control whose label and variant follow the current state (Preview, Native Logs). Loading replaces the icon slot without changing width.

## 6. Reusable primitives: DRY and KISS

One shared primitive owns each repeated interaction, inside
`apps/desktop/src/renderer/ui/`. Create a primitive only when migrating a real use
site, and move existing consumers in the same change. Do not scaffold unused
components.

Implemented primitives: Notifications (`useNotify`, `useCopyText`: the one place for the result of an
action outside the device panel, such as "Copied the request as cURL."; bottom right of the workbench,
never over the device panel, newer notifications stacked above older ones, each closing by itself after
four seconds or with its own close button, at most five; persistent errors stay in the workspace banner
and field validation stays next to its field), ValueDiff (changed values as path, before and after; Re-renders and
Zustand) and ValueTree (a folding JSON tree on native `<details>`; React Query data),
Button/IconButton, Field (stacked or inline), TextField,
SelectField (default or compact), Stack, ActionGroup, PanelHeader, PanelSection,
StatusBadge, SelectableRow, DataTable (with DataTableGroup, visually hidden column names and SelectableTableRow: the whole row selects, only the row draws hover and the one selected marker), TableAction, ActionMenu, ConfirmDialog, InspectionPane, DetailPanel, DetailFacts, JumpToCode, StatusNote, Logo,
Splitter (shared by InspectionPane, drawer and dock), CommandPalette and InfoPopover
(secondary details such as retention limits). The drawer and dock live in
`Workbench.tsx` as shell composition. Planned, each with its first real consumer:
ToolHeader, LogStream and SetupChecklist.

Each primitive exposes a small typed semantic API: named variant and size, native
attributes, accessible label and callbacks. No universal style objects or unbounded
padding/colour/height props. Primitives never fetch logs, run device commands,
access storage or launch editors. Composition preserves native roles, labels, refs,
focus, keyboard behaviour, disabled states and test hooks. Feature wrappers may
position primitives but may not override their padding, border, font size or focus.

ESLint rejects raw button/input/select/label elements outside the primitive directory.

## 7. Desktop layout

Target 1440 x 900; also verify 1280 x 800, 1760 x 1100 and 200% zoom (narrow layouts).

- **Header**: one row of 56px, also the macOS title bar (empty header space drags the
  window; every control is excluded from dragging). Logo, a Project select with a
  folder icon button ("Add project") beside it, a Device select, Connect, the device
  panel's menu and Reload while that panel is closed, and a toggle for the device panel.
  The command palette opens from "Shortcut" in the sidebar, above Preferences. Labels are the
  selects' own text and `aria-label`s, not text above the control: "Select project" and
  "Select device" are the placeholders. There is no Metro select (Metro is the
  project's own), no separate Refresh button (Reload lives in the device panel, or in the header while the panel is closed) and the App
  select appears only when several live runtimes match. Connect (success variant)
  starts the project's Metro and opens the installed development build on the selected
  device, and leaves the device panel as the developer set it; while a Build & install runs it reads
  "Building…". Build & install is a command palette and Setup action. Below 1200px the
  actions move to the first row and the selects wrap below.
- **Sidebar**: 208px, grouped as Runtime (Console, Native Logs, Network, Storage), Build (Assets) and Plugins (Re-renders, Zustand, React Query, SQLite; a check when the app reports it, "Setup" when it does not, the latter as plain secondary text so every row keeps the Runtime rows' 36px height), with Setup, Metro, Shortcut (opens the command palette, which lists each command with its shortcut) and
  Preferences at the bottom. There is no Preview entry: the device panel has its own
  toggle. Current destination marked by fill, weight and the accent marker. Cmd+B
  hides or shows it; below 1200px it becomes the compact menu. An icon rail is not
  used: BKB has no tool icon set, and inventing one is not justified by this change.
- **Main**: ToolHeader plus tool content, list/detail via the existing InspectionPane
  rules (35-65% split, 12px divider hit area, keyboard resizing, narrow Back with
  focus and scroll restoration).
- **Detail header** (`ui/DetailPanel`, the only owner; InspectionPane draws none): the primary
  identity on the left in mono semibold like the same column of the list (a StatusBadge beside
  it for a state, never joined text), the actions on the right (one Jump to code, `ui/JumpToCode`,
  disabled with the reason in a tooltip when the location is unknown), the close control last (Back
  in a narrow pane that replaces the list). Facts (`ui/DetailFacts`) are label and value rows in two
  aligned columns, label secondary, value mono for technical data and regular for names, all
  selectable; no " · " between facts; a long path is cut from its start so the file name and line
  stay visible, with the full path in the tooltip. Facts sit right under the bar in plugin, Metro,
  Network, Re-renders and Assets details and in the footer of a Console log. Used by
  Console, AsyncStorage, Zustand, React Query, Network, Re-renders, Assets, Asset
  Explorer and Metro.
- **Device panel**: a full-height column at the right edge of the window, beside the header,
  the workbench and the status bar (the header and status bar span only the remaining
  width; the header's toggle sits at its right end, next to the panel) (320-720px, default 420px),
  resizable with pointer or arrow keys, closed until the first Connect. One 56px bar holds
  an Interact | Inspect segmented control (the chosen segment is filled; Inspect uses the
  accent), a blue Reload button with its label (disabled without a connected app, tooltip
  with the reason) and a close button; the device and process verification runs by itself; the device
  and app names are not repeated there. The live screen follows, as large as the pane
  allows with 20px around it, in a rounded bezel; Inspect mode adds an accent frame, a
  crosshair and the outline of the component under the pointer. Under the screen a pill of
  navigation buttons (Back, Home, Recents, App drawer) sends them to the device. Until the
  first frame arrives a phone-shaped placeholder with a spinner and a one-line message stands
  in, so the panel never shows an empty rectangle; the "Inspector is not active in this app"
  block with Copy setup appears when the app reports no inspector. A successful
  Connect does not open or close it. Cmd+P and the header toggle (a phone icon, shown active while the panel is open) open or close it, and closing it
  stops the live stream. Preferences has a "Device preview" switch (Device page) that removes the
  panel and its toggle; Reload (Cmd+R and the palette) works either way. Open state,
  width and the switch are saved with the view preferences. BKB verifies the selected
  app process by itself after Connect, independently of the panel.
- **Drawer**: bottom pane (160-640px, default 280px) with Console, Network and
  Re-renders tabs; the tab matching the main tool is hidden. It opens from its header toggle or the command palette.
- **Status bar**, 24px single line: agent state, runtime and drop counts, latest
  notice truncated with its full text in a tooltip.
- **Keyboard**: the command palette opens from its header button (Escape closes, focus
  returns), Cmd+1..9 tools, Cmd+B sidebar, Cmd+P shows or hides the device panel, Cmd+Shift+R runs Connect (ignored while Connect cannot run; the refresh shortcut cannot be set to it). Cmd+J selects Interact and
  Cmd+K selects Inspect in the device panel; Esc also returns to Interact. Shortcuts are
  ignored while a shortcut recorder is active.
- **Narrow**: below 1200px the device panel overlays the workbench as a sheet. Drawer
  and sidebar sizes are session presentation state; the device panel preferences are
  the only saved layout state. No horizontal shell overflow at any width.
- **Window**: opens at 90% of the display work area (at most 1760 x 1100), cannot be
  smaller than 1280 x 800 (clamped to the display) and remembers its last size and
  position. Narrow layouts remain reachable through zoom.

Long names truncate with an accessible full value. Invalid, unavailable or
disconnected selections stay explicit; switching panels never changes event or
command ownership. No tool relies on colour or a mouse gesture alone. Overlays and
menus fit the viewport, handle Escape and return focus.

## 8. Tool presentation and states

- **Console / Native Logs**: terminal-like stream, oldest at the top, one 36px Geist
  Mono row per event with aligned columns (level spelled out in uppercase (ERROR, WARNING, INFO, DEBUG, the same in the detail header), time with
  milliseconds, source, channel, message with a one-line payload preview or span
  duration). Error and warning rows carry a 6% semantic tint and secondary metadata
  colour. ANSI colour codes in messages render as semantic tones. The selected row
  wraps in place; full payloads, tables, spans and stacks open in the shared detail
  pane. Consecutive identical events always group into one row with a count (presentation
  only); gaps over 5 seconds show a divider. The toolbar is one search field plus Level,
  Source and Channel selects and a filled red Clear logs button (trash icon, then label)
  that empties the view for the selected scope without deleting the agent's history. Wide
  panes (over 900px) keep everything on one row; below that search and Clear stay
  together on the first row and the selects share the second equally; under 520px the
  selects stack full width and Clear shows only the icon. The search accepts
  `level:`, `source:`, `channel:` and `file:` tokens with free text. Tail follow keeps
  the newest row visible while the reader is at the bottom; otherwise a "N new" button
  appears and the view never moves on its own. Up/Down or j/k move between rows, c
  copies the focused event, and row text is selectable.
- **Inspector**: live device mirror (Android emulators and phones; Apple Simulators
  view-only), Interact and Inspect
  modes (Cmd+I toggles, Escape returns to Interact), hover outline with the inspect box
  and component name, a plain click pins the outline, Command-click (Ctrl-click on Windows
  and Linux, remappable in Preferences) opens the source in the editor at once; no detail
  panel in the live view. The inspector session is prepared once when the screen appears, so
  switching modes is instant, and "Inspection cancelled" shows briefly when Inspect is left.
  The screenshot preview keeps the ancestry list with dimmed host views and per-node source, props as key/value rows,
  "Search logs for <file>" and "Re-renders" cross-links. See [ELEMENT-INSPECTOR.md](docs/ELEMENT-INSPECTOR.md).
- **Network**: Name, Method, Status, Type, Size and Time columns as in Chrome's Network panel
  (the `request` DataTable layout; Name is one line cut with `ui-truncate` and the whole URL is
  its tooltip; a size BKB does not know reads `-`; a failed row draws its name in `--danger`).
  The toolbar has a request type SegmentedControl
  (`All | Fetch/XHR | Image`, each with its count) in the Toolbar's `segments` slot, and no selects:
  search, segments and actions share one row down to 900px, below which the segments take a row of
  their own. The actions are the Oldest first / Newest first toggle (`OrderButton`, an arrow icon, `aria-pressed` for newest first), Pause and the
  red Clear requests; capture coverage is not shown on this page. Beside an open detail the table keeps Name and Status only. Without an app,
  or with a stopped app and no requests, the empty state says so and offers Connect. An image request
  shows a facts block (`DetailFacts`) above the Response and Request tabs and no preview of the
  image. The method and
  the status code are `ui-tone` text: GET green, POST orange, PUT and PATCH blue, DELETE red, others
  secondary; 2xx green, 3xx blue, 4xx orange, 5xx and failed requests red, pending or partial secondary.
  The word or number always carries the meaning, the colour only adds to it. The URL stays on one
  line with its full value as the title.
- **Network, Assets, Storage, Re-renders**: aligned tables, details in the
  shared list/detail pane, existing data and safety rules unchanged.
- **Zustand**: one row per store update (time, store, action, the change in one line), oldest
  first and following the newest, identical updates folded into one `×N` row. The detail is the
  changed paths as ValueDiff (Added, Removed or Changed in words, None for a side that does not
  exist), with the store, the time and where it is created (Created in) as facts under the header and Jump to code in the header. "State now" is a ValueTree of what the
  store holds, read from the app. See [PLUGINS.md](docs/PLUGINS.md).
- **React Query**: a Queries | Timeline control in the toolbar. Queries are rows of key as written
  in code, status in words, observers and last update; the detail has Refetch and Invalidate
  (disabled with the reason in a tooltip), the data as a ValueTree and recent events; the header has the query key with its status badge and Jump to code, and the facts are Client, Observers, Fetched, Updated and Created in. Timeline is
  the `timeline` DataTable layout. The empty states of both plugin tools reuse the storage icon:
  state and cache are data stores, and the icon set has five names that this redesign does not
  extend.
- **SQLite**: a Tables | Query log control in the Toolbar's `segments` slot, the view's search
  (tables or statements), Pause ("Pause updates") and the red Clear. Only the app's databases are
  listed, each by file name, never by path or source; databases Android libraries keep and
  internal tables (`android_metadata`, `room_master_table`, `sqlite_sequence`) are not shown. The
  list is the `outline` DataTable (one DataTableGroup per database, tables with row counts). The
  table side has one slim bar, its own row search (words or `column:value`) and Rows | Schema, and
  no title or sentence above the rows. Rows are the `grid` DataTable: no row-number column,
  columns as wide as their values, only values over about 60 characters cut, every column left-aligned (the first like the rest),
  `NULL` muted, column names sticky; pages load by themselves up to 1,000 rows. Rows | Schema stays at the bar's right edge in both views. Schema is the `columns` DataTable
  (Column, Type, Constraints as badges: Primary key, Not null, Default) and an Index table that
  marks SQLite's automatic indexes; no Kind or Rows facts (the list has the count). Query log is the `statements` DataTable (Time, Database
  by file name, Operation, Statement taking the rest, Duration, Rows). In both, a row's detail is a
  DetailPanel beside the list on a wide pane and opens in place under its row on a narrow one, as in
  Network; a row's columns are flush DetailFacts with `longLabels`, separators edge to edge. Empty states use the storage icon.
  See [SQLITE-PLAN.md](docs/SQLITE-PLAN.md).
- **Setup** (sidebar label; view id `connections`): a progress bar with "N of M required steps
  done" (optional steps do not count), then checklist rows for Project, Config, Tools, App, Device and
  Metro, each with a status marker, a Done/To do/Optional badge and its actions. The first step still
  to do reads "Next" and has the hover fill. Without a project, Setup shows a short welcome with the
  three steps ahead and the Add project button.
  Connected apps, tool coverage, integration examples, devices, LAN pairing and
  project details sit below in collapsed disclosures. The Metro row links to the Metro page.
- **Metro** (view id `metro`): a machine-wide list of Metro servers, merged by loopback port from the
  Metros BKB started, the endpoints projects saved, the ports their bkb.config.json files
  reserve and what a scan of 8081 to 8120 finds. A DataTable grouped Running and Not
  running (Port in Geist Mono, Project with a "This project" marker and a long folder cut to
  its last two folders, Status in words, and a narrow right-aligned actions
  column whose "Actions" name is for screen readers only) beside an InspectionPane detail (endpoint with Copy, project
  folder, PID and command, Node version, reservation, Devices (the devices whose app loaded its bundle from this Metro, by the origin the SDK reports, not a count), build output, Open in
  Console). A row shows one primary action as a compact 32px labelled button with an icon, a tooltip
  and an aria-label with the port (Stop: outlined danger with a solid square; Reconnect: outlined
  secondary with the refresh icon; none for a reserved port) and an ActionMenu (⋯, a bordered
  32px square) with the rest: Restart, Reconnect, Open in Console, Copy URL, Use
  another port, then a separator and Forget in the danger colour; unavailable items are
  disabled with the reason. Force stop is a labelled red button in the row only while a stop
  has not finished. The detail pane keeps every action as a labelled button. Stop asks first for a Metro BKB did not start (ConfirmDialog), only for a PID that
  listens on the port per lsof and whose port answers /status as a running packager; a
  Metro that ignores SIGTERM for 5 seconds shows Force stop. It scans on open, after each
  action and on Scan ports, never in the background.

Every data region has loading, empty, error, disconnected/limited and populated
states. Empty states use one sentence saying why, one action, and a Setup link when
setup is missing. Errors use a human sentence with raw commands in a collapsed
disclosure. Live updates never steal focus or force scroll. No per-event assertive
announcements.

## 9. Implementation and layout acceptance

A palette change does not complete the migration. The gate includes:

1. Register Geist Sans, define the Graphite token/base layer, remove Sticker tokens
   and fonts once no consumer remains.
2. Migrate existing primitives to Graphite recipes without behaviour changes.
3. Compare identical primitives across views: equal border-box size, insets, gaps
   and focus treatment for the same recipe and state.
4. Test 1440/1280/960 widths, 200% zoom, both themes, long names, wrapped actions,
   scrollbars and pane transitions. No overlap, clipped focus, header drift or shell
   overflow; horizontal scroll only inside wide data regions.
5. Capture real Electron screenshots, check font loading, 14px minimum, rendered
   contrast, focus, preview coordinates and virtual row geometry.
6. Run the antislop Delivery Gate for each delivered phase.

A documentation update cannot establish zero layout defects.

## 10. References

- [UX redesign plan](docs/UX-REDESIGN.md) and [decision 0004](docs/decisions/0004-ux-redesign.md).
- [Brand assets](assets/brand/) and [font assets](assets/fonts/README.md).
- [Desktop workflow requirements](docs/DESKTOP-DX.md).
- [Engineering standards](docs/ENGINEERING.md) and [active TODO](TODO.md).
- Implementation: [tokens](apps/desktop/src/renderer/tokens.css),
  [primitive recipes](apps/desktop/src/renderer/ui/primitives.css),
  [logo](apps/desktop/src/renderer/ui/Logo.tsx),
  [Electron theme checks](scripts/theme-desktop-checks.mjs) and
  [control state checks](scripts/theme-control-checks.mjs).

## Preferences

One category at a time: General (Theme as System, Light or Dark; Danger zone with Remove
project, which asks first), Device (the device panel switch), Memory (memory for full bodies
and long values), Editor (global editor and, with a project selected, its own override) and
Shortcuts (open source gesture, keyboard shortcut, Reload shortcut, each with a Record button
and its keys as keycaps, plus a box to try them). A list of categories sits at the side; in a
pane narrower than 40rem it becomes tabs. Settings live on cards (`SettingsCard`) of rows
(`SettingRow`: name and one line of help on the left, control on the right); the lines between
rows, under the title and beside the category list run from edge to edge. Every setting is saved
as soon as it changes (editor and shortcuts after half a second, with a "Saved." notice); a
card header offers Restore defaults. There are no Save buttons.
