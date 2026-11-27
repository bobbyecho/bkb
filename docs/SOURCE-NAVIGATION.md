# Source navigation preferences

Open **Preferences > Editor** and **Preferences > Shortcuts** to configure the editor and input bindings.
Shortcuts are global to this BKB installation. The default editor can be overridden per registered project. Preview [element inspection](ELEMENT-INSPECTOR.md) now displays hierarchy, props and
source metadata and opens the selected source using these preferences. Android and iOS Simulator
orientation acceptance is recorded for BKB-038; the separate
[Android feasibility probe](ANDROID-INSPECTOR-PROBE.md) retains its earlier execution evidence.

## Defaults and scope

- Open source gesture: **middle click**, meaning pressing the scroll-wheel button.
  Rotating the wheel does not trigger source navigation.
- Preferred editor: **Visual Studio Code**. Cursor, Windsurf and a custom editor are available.
- Keyboard alternative: **Command + Shift + Enter** on macOS; the platform default
  uses Control instead of Command elsewhere. This does not imply desktop release support elsewhere.

Changes are saved by themselves half a second after the last edit (a "Saved." notice
confirms it); an invalid value is not saved and its reason shows on its row. Settings
remain after a page reload or application restart. Switching projects does not change the
global preference. Under **This project** on the Editor page, choose **Override** to save an
editor for the selected project, or **Use global**. Overrides do not change shortcuts.
**Restore defaults** on the Editor and Shortcuts cards resets both the editor and the
shortcuts (Reload included) and saves them.

## Record a binding

Use the **Record** button of the row. The primary gesture accepts
mouse buttons with optional modifiers or a keyboard combination. The independent
keyboard alternative always requires keyboard input. Keyboard bindings use physical
key codes. Bare typing, an unmodified left click, and reserved app quit/close/reload
bindings are rejected. Escape, cancel, focus loss or leaving Preferences ends recording.
App menu shortcuts are suppressed only while an owned recorder is active.

The **Try the shortcuts** box checks either binding and reports each detection.
It does not select a component or launch an editor. Changing a binding does not
install a global operating-system mouse or keyboard hook.

## Custom editor

Choose **Custom editor**, enter an executable path or use the file picker, and
provide a JSON array of separate arguments. For a VS Code-compatible CLI:

```json
["--goto", "{file}:{line}:{column}"]
```

The shared source launcher substitutes `{file}`, `{line}`, and `{column}`. At least
one argument must contain `{file}`. Arguments stay separate strings; shell syntax
and environment-variable expansion are not supported. Choosing/saving an editor
never executes it. VS Code execution is verified in the Android probe. Cursor, Windsurf, and
consumer-specific custom editors still require installed-CLI validation.

Preferences use a versioned, validated local `navigation-settings.json` in BKB's
application data directory. Writes are serialized and atomic, with private file
permissions. Invalid input does not overwrite saved settings. Corrupt files produce
a visible read error rather than a silent reset. Theme preferences retain their
existing independent storage.

## Integration contract

The protocol exports navigation schemas, defaults, a shortcut description function,
and an exact input matcher. The renderer and privileged IPC boundary validate data.
The inspector should invoke navigation once when either binding matches inside
its preview/tree context, ignoring typing fields, repeated keys and IME composition.
Use the visible Open in Editor action as an equivalent route. Main-process source
validation, canonical project-root restrictions, and editor execution are implemented
and exercised by the separate Paper/Fabric harness. Console source resolution and project editor overrides are implemented. Preview element selection and frame ownership are implemented. Preview-to-editor actions are implemented; BKB-039 records nested/list/modal/shared-source acceptance and renderer limits in [the acceptance guide](INSPECTOR-ACCEPTANCE.md).

## Refresh shortcut

The same persisted settings now include Refresh, defaulting to Command + R on macOS
and Control + R elsewhere. The shared recorder rejects Open Source conflicts and
reserved application/editing keys. Existing settings files receive the platform
Refresh default on read. Every shortcut/editor change is saved by itself;
restore defaults includes Refresh. See [Refresh behavior](REFRESH.md) for runtime,
Metro and shell reload boundaries.

## Console source locations

Select an event and choose **Jump to code** in the detail header. Supported V8/Hermes stack
strings can resolve local JS/TS sources or map development bundle locations through
the project's registered Metro `/symbolicate` endpoint. Expo Hermes bundle URLs
are normalized before mapping. Resolution happens on that click, is bounded to ten frames and opens the first resolved frame;
unsupported stacks and missing sources have visible reasons. The SDK records the call site of every log it captures (`console.*` calls and
`logger.log`, `table` and `startSpan`, but not its own network and render events) as the
`bkb.stack` tag, a few frames in one short string. **Jump to code** resolves the first
frame that is not inside a dependency (`node_modules` or `@bkbdev/core`) through the live
Metro source map and opens it, so a log written in your code opens the line that wrote it
and a log written by the SDK, Metro or a library says so instead. An error's own stack
in the payload takes precedence over the call site.

**Jump to code** opens the saved project editor override or current global default. The desktop verifies the retained event,
connected runtime, workspace registration and canonical source path again before
launching. A changed file, cleared event, disconnected/replaced runtime or changed
registration requires resolving again. Source handles expire after two minutes;
only 32 are retained in memory. Files must be regular supported text within the
project or an explicitly declared monorepo root; another registered sibling project
is excluded. Launch arguments remain separate strings without shell evaluation.

Bundle mapping uses the **current live Metro map**, not a stored historical map.
It cannot guarantee an old event still corresponds to the current source revision.
Only local registered endpoints and Android emulator loopback aliases are accepted;
LAN bundle hosts, offline source maps and production/minified artifacts are not yet
supported. Symbolication uses a four-second request timeout, no redirects and a
64 KiB response limit. No original source content or map is persisted by this feature.

Run `pnpm test:source-console-desktop` after building for two-project routing,
project/global editor execution, mouse/keyboard actions, source changes and agent
failure. The native probe supports `BKB_SOURCE_PROBE=1` for a real development stack
mapped through Metro; installed editor applications are not launched by that probe.
