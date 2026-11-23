# Saved context and presentation preferences

BKB-025 restores the last selected workspace and remembers Metro, device and
app/runtime selection independently for each workspace. Identity uses the local
workspace ID, not the project name or shared logical project ID. Same-name
worktrees remain separate choices and show their canonical roots in the selector.

A first installation with one registered workspace selects that workspace. With
multiple workspaces and no saved selection, choose explicitly. Removing the selected
workspace clears the selection and selects the workspace that remains; with none left
the selector shows **Select project**. The same applies to a saved workspace that is
no longer registered.

## Available, disconnected and unbound choices

Restoration preserves the chosen IDs. A missing device stays selected as
**Unavailable device**; a runtime that is gone reads as all apps and is never replaced
by a different app, and there is no Metro choice (Metro is the project's own). A discovered disconnected or
unauthorized device keeps its explicit status. The header offers real devices only;
the former **Unbound runtimes** and **No Metro binding** choices are gone, and a saved
`unbound` device reads as no device selected (**Select device**). With exactly one
connected device, it is selected automatically.

Selection is a view preference, not connection evidence. Restoring it does not
attach Metro, start Native Logs, reconnect a LAN lease, or restore an OS process
binding. Refresh/inspection/native actions retain their current capability and
ownership checks. An unavailable context stays empty until the user chooses an
available context or explicitly reconnects/verifies the required tool.

Changing device or Metro explicitly resets the runtime selection to All runtimes,
as before. Switching workspace restores that workspace's saved selectors. A new
runtime nonce is a new target: it does not inherit the previous runtime's selection
or filter preferences merely because its app name matches.

## Target-scoped filters

Console and Native Logs save search, level, source and channel filters separately
for each workspace/layer/Metro/device/runtime scope. For example, a redux channel
filter in one runtime does not change a second runtime or another workspace. A
saved channel with no currently retained events appears as **Unavailable channel**;
it is not silently replaced by All channels.

Selected events, Pause state, list contents and diagnostic payloads are not saved.
Other tools keep their existing bounded session presentation caches; this ticket
does not persist asset snapshots, image loads, storage reads or provider identities.
Editor preference, element-selection shortcut, Refresh shortcut and theme remain
global settings with their existing storage and behavior.

## Storage and failure handling

Preferences use renderer localStorage under the existing `bkb://app` origin, using
`bkb.presentation.v1`. The allowlisted versioned schema accepts only selector IDs,
endpoints and the filter fields above. No SDK project token, LAN token, active
connection, capture state or diagnostic data is written by this preference store.
Search text is user-entered preference data and is saved as typed.

The store keeps up to 32 workspace contexts and 32 log-filter scopes, within 65,536
serialized characters. Old entries are removed when necessary while preserving
the selected workspace context and latest filter choice. Settings are isolated by
the Electron profile/application data directory. The normal quit/last-window-close
path flushes DOMStorage before agent shutdown. Abrupt termination or disk failure
can still lose recent preference changes.

Invalid, unsupported, oversized or unreadable stored data falls back to defaults
and displays a restoration message. It is not automatically overwritten during
single-workspace selection. An explicit context/filter change can save fresh
validated preferences. Failed writes retain session choices and display that they
could not be saved. These failures do not prevent the debugger from starting.

## Verification

`pnpm test:context-desktop` uses two temporary same-name workspaces, three host SDK
runtimes and two Electron launches. It verifies per-runtime and per-layer filters,
workspace switching, last-window-close/restart restoration, missing runtime/channel,
missing device/Metro, unavailable project after removal, disabled Refresh/native
actions and no restored events/runtime registry/native capture/LAN lease.
Light/dark themes, select geometry, contrast and 200% zoom are checked.

Focused tests cover strict persistence fields, settings failures, invalid/oversized
records, size eviction and newest/selected context preservation. The existing
workspace-context tests cover explicit replacement and the 32-entry bound. This
is presentation/restart evidence; the two-device routing matrix remains BKB-026.
