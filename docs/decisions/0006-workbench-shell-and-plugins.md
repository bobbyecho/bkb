# 0006: Workbench shell, device panel and Plugins section

Status: owner-approved on 2026-11-23 (part A of `docs/WORKBENCH-AND-SDK-PLAN.md`).
BKB-113 through BKB-116 and BKB-118 are implemented; BKB-117 (Plugins) follows with the SDK work.

## Context

Inspection needed back-and-forth between menus: Preview was a sidebar destination that
toggled a dock, the header carried a Refresh button and a wide command input in two
rows, and the window opened small. The owner asked for a device-focused right panel, a
more compact header and a larger window.

## Decision

1. The sidebar no longer lists Preview. The device panel is a full-height column at the right
   edge of the window (the header and status bar span the rest) and holds everything about
   the device: an Interact | Inspect segmented control, a Reload button (Cmd+R) and close.
   The app process is verified by itself after Connect; there is no manual verification menu. The live screen is large, with the
   navigation buttons under it; Command-click (Ctrl-click elsewhere) on a component opens its
   source at once.
2. The panel opens from a header toggle, Cmd+Option+B, the command palette and a
   successful Connect, on emulators and physical phones alike. Closing it stops the
   stream. A "Device preview" switch in Preferences removes the panel and its toggle;
   Reload keeps working without it.
3. Open state, width and the switch are saved with the view preferences. They are view
   state, not connection state.
4. BKB verifies the selected app process by itself once per runtime and device, so
   Native Logs and the preview work after Connect with the panel closed or switched off.
   The manual verification stays in the panel's menu and in Setup.
5. The header is one 48 px row and doubles as the macOS title bar. Labels above the
   selects are replaced by placeholders and `aria-label`s. The command trigger is a small
   search button with a `⌘K` keycap. The Refresh button is removed from the header.
6. The window opens at 90% of the display work area (at most 1760 x 1100), cannot be
   smaller than 1280 x 800 (clamped to the display) and remembers its last bounds.
7. When the connected app reports no element inspector, the panel says so and offers
   Copy setup; the live screen stays usable.
8. A Plugins sidebar group with three-state markers (active, set up, unknown without an
   app) and setup pages is planned as BKB-117 and decided separately when built.

## Consequences

- Cmd+1 through Cmd+9 shift by one because Preview left the tool list.
- A 1280 px minimum window removes side-by-side placement with an emulator on small
  laptop screens. Narrow layouts stay reachable through zoom, and smokes set
  `BKB_WINDOW_MIN=0` to exercise them.
- Smokes set `BKB_DEVICE_DISCOVERY=0` so their results do not depend on attached devices.
- The device panel's saved state adds a `devicePanel` entry to the presentation
  preferences; older saved preferences load with its defaults.
- A runtime that disconnects stays selected while no live replacement exists, so its
  retained history stays readable; the App selector lists it as disconnected. Removing
  the selected project selects the one that remains.
