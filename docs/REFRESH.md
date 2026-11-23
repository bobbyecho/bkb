# Development Refresh

The toolbar Refresh button reloads development clients. It does not restart an
externally owned Metro process, clear caches or reload BKB's Electron shell.

## Choose the scope

Select one SDK runtime to invoke only its configured reload callback. BKB checks the
workspace, current authenticated socket and exact runtime generation. A runtime
without this capability shows a reason; BKB never silently falls back to broadcast.
Device selection alone cannot authorize or infer a reload destination.

To broadcast, select one registered Metro endpoint and All runtimes. The scope hint
explicitly says all clients of that bundler, including clients outside the selected
device filter. All Metros and No Metro binding cannot authorize a broadcast. Endpoint
registration and canonical workspace ownership are checked again before sending.
Changing endpoint registration invalidates a pending broadcast, including removing
and re-registering the same address. Multiple pending operations and duplicate
requests are bounded; a failed or unconfirmed request is not automatically retried.

Metro's version-2 `/message` reload broadcast is sent over the selected loopback
origin. Some Community CLI versions do not acknowledge broadcasts. BKB reports the
transport write as sent, never as evidence that every client reloaded. SDK success
means its callback returned; a replacement runtime is observed through normal SDK
pairing with a new runtime ID. Successful invocation consumes the old runtime reload
capability, preventing another command to a native socket that survived JS replacement.
Select the replacement runtime to enable Refresh again. Timeout errors explain that a reload may already have
happened. Re-select the new runtime after replacement; old generations stay invalid.
No CDP reload method or private native reload broadcast is assumed as a fallback.

## Enable one SDK runtime

Register the reload callback on the first logger creation, before another module
reuses the same logger configuration:

```js
import { DevSettings } from 'react-native';
import { createLogger } from '@bkb/core';

const logger = createLogger({
  ...configuration,
  enabled: __DEV__ && configuration.enabled,
  reload: () => DevSettings.reload(),
});
```

The SDK advertises `sdk-reload-v1` only when that function is present. The base SDK
has no React Native runtime import. It validates commands against its own runtime ID,
deduplicates recent request IDs, catches callback errors and reports an invocation
result. Production-disabled logging never creates a command socket or invokes reload.
Use an app-specific Expo development build; Expo Go is excluded.

## Keyboard preference

The default is Command + R on macOS, Control + R elsewhere. Preferences > Source
navigation and Refresh > Refresh shortcut uses the shared recorder. Save source
navigation applies the editor and all shortcut changes atomically. Restore navigation
defaults restores Refresh too. Existing settings files receive the platform default
when the optional Refresh field is missing.

Conflict validation rejects Open Source bindings, reserved app/window/edit commands,
and DevTools keys. Unsaved changes do not affect the active shortcut. Escape cancels
recording, and recording temporarily releases the application shortcut handler.
Default reload keys (Command/Control + R, shifted variants and F5) cannot reload the
Electron shell, even after Refresh is remapped. The View menu has zoom, fullscreen
and DevTools actions without a shell Reload item. The scope/status row is separate
from the toolbar so descriptions do not inflate its height at narrow widths or zoom.

## Verification scope

`pnpm test:refresh-desktop` checks button invocation, recorded shortcut conflicts,
save/readback, remapping through Electron native key input, suppression of the old
shortcut, no shell navigation, shared select spacing, contrast and both themes at
960/1440 widths and 200% zoom. Playwright keyboard injection bypasses Electron's
before-input event, so it is used for the renderer recorder only.

`BKB_ANDROID_SERIAL=emulator-5554 pnpm test:refresh-native <fixture>` checks SDK
`DevSettings.reload()` produces a new runtime, rejects the previous runtime and sends
a Metro broadcast. App/entry, pairing and configuration inputs are restored and
hashed. It reuses the three existing APKs and pinned fixture toolchains. The setup
module runs before shared logger consumers; the probe adds no new fixture project.
Native coverage is exactly RN 0.62.3, RN 0.70.15 and Expo 58/RN 0.88.1 on Android.
Other RN minors, operating systems and native reload behavior remain unverified.
