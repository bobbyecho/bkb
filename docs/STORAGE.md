# Read-only Storage

S9 implements explicit development provider registration, authenticated reads and
the Storage desktop tool. It is independent of custom log adapters, native process
binding and the unfinished Asset Explorer/automatic Images work. The owner explicitly
prioritized S9 on 2026-11-19; that does not complete the earlier alignment tickets.

## Setup

With `@react-native-async-storage/async-storage` installed, there is nothing to set up.
The Babel plugin (`@bkbdev/core/babel`) detects the installed package by resolving it from
the project root, and `@bkbdev/core/register` opens a read-only Storage connection named
`<app> Storage` in development. Switch it off with `storage: false` in the Babel options.
Rebuild the app-specific native binary when installing AsyncStorage. Expo Go remains
unsupported.

### Explicit setup (advanced)

Other stores, or several providers, need a provider you create. Initialize once outside
render; the SDK stays inert outside development builds:

```ts
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAsyncStorageProvider, createStorageDiagnostics } from '@bkbdev/core/storage';

// The configuration comes from bkb.config.json through '@bkbdev/core/register'. Pass
// { config } as a second argument only when the Babel plugin cannot find that file.
export const storage = createStorageDiagnostics([
  {
    provider: createAsyncStorageProvider(AsyncStorage, 'Application'),
    version: require('@react-native-async-storage/async-storage/package.json').version,
    enumeration: 'native-all-keys',
  },
]);
```

Either way this is a separate authenticated SDK runtime connection (the desktop treats it
as a provider, not an app). Select the project and provider/namespace in Storage. Names do not associate
transports, Metro endpoints or native devices. The SDK core remains independent of
React, AsyncStorage and native libraries; the caller injects the reader.

AsyncStorage's legacy `multiGet` and modern `getMany` read interfaces are supported
explicitly. Native verification uses 1.17.11 for RN 0.62/0.70 and Expo 58's pinned
2.2.0. The modern interface has an adapter test, not a new native compatibility claim.
See the official [v2 API](https://react-native-async-storage.github.io/2.0/API/) and
[v3 migration](https://react-native-async-storage.github.io/latest/migration-to-3/).

## Project-defined providers

Pass a `StorageIntegration` with a `ReadOnlyStorageProvider`, version and enumeration
mode. The public types are exported from `@bkbdev/core/storage`. Each provider has a
unique `(id, namespace)` within that connection:

```ts
import type { ReadOnlyStorageProvider } from '@bkbdev/core/storage';

const provider: ReadOnlyStorageProvider = {
  id: 'application-settings',
  namespace: 'User interface',
  listKeys: (request) => applicationSettings.listKeys(request),
  readValues: (keys) => applicationSettings.readValues(keys),
};
```

`listKeys` returns `{ keys, truncated, nextCursor?, revision? }`; `readValues` returns
one result per requested key: `{ key, status: 'found', value }`, `{ key, status:
'missing' }`, or `{ key, status: 'unavailable', reason }`. Values are strings. Custom
providers supply their own pagination and truthful coverage. Do not register secure
storage or keys the application does not intend to expose for development inspection.

`disposeProvider(id, namespace)` invalidates the provider, pending reads and key IDs.
`disconnect()` releases the connection and all listings. A disabled integration
does not inspect providers or open WebSocket. Provider implementation failures use
a generic error so exception text cannot expose data over the wire.

## Desktop workflow

Storage shares InspectionPane, Field, SelectField, SelectableRow and Button with the
other tools. Refresh keys starts a new listing, enumerates bounded pages, and resets
selection. Search covers retained labels across those pages; UI pages contain 50
keys. Large/incomplete listings are labelled. Key labels are limited to 128
characters; opaque IDs distinguish keys with the same visible prefix.

Selecting a key reads its value on demand. Raw preserves permitted original text;
JSON formats valid complete JSON for inspection. Refresh value re-reads only that
key. Missing, unavailable, failed and truncated values have explicit states; keys and
values are shown as stored, credential-like ones included (decision 0009). Copy is
available only for complete previews. Wide layouts resize their
list/detail panes; narrow layouts use Back and restore row focus. Both themes retain
14px minimum text and contained scrolling at 200% zoom.

There is no storage write, edit, delete, clear or export command. Refresh is a read.
No cross-restart storage history or value polling is introduced. Tool/context changes
cancel pending work and discard late UI results; provider/runtime disposal invalidates
pending agent reads. In-flight native reads may finish, but their cancelled results
are discarded. New runtime/provider identities cannot reuse an older listing.

## Bounds and consistency

| Boundary                | Limit                                                              |
| ----------------------- | ------------------------------------------------------------------ |
| Provider registration   | 4 per SDK connection; 16 active agent providers                    |
| Key page / listing      | 50 keys / 1,000 retained keys                                      |
| Raw key / visible label | 2,048 / 128 characters                                             |
| Value read              | 20 keys per request, only previously listed opaque IDs             |
| Preview                 | 4,000 characters; 8,000 text characters shared across a read batch |
| Request / key refresh   | 5-second request deadline; UI stops paging after 15 seconds        |
| Pending reads           | 1 per provider, 8 across the agent                                 |

AsyncStorage enumerates all native keys before the adapter applies its desktop cap;
this does not bound native enumeration cost. Reads are best effort and not an atomic
snapshot. Keys deleted or changed after enumeration return current provider results.
Provider-paged integrations declare that coverage separately. The agent processes
Storage requests asynchronously so cancellation, shutdown and workspace removal
remain actionable during a slow provider read.

Sensitive key names are masked before transport, and their values are not requested
from the provider. Nested JSON credential fields and recognizable credential strings
are redacted. Oversized or unsafe JSON is withheld/truncated before transport, with
an additional agent privacy check. A value containing redacted fields is withheld
as a whole by the agent. Generic heuristics cannot classify arbitrary application
secrets; use a project-defined provider to limit the exposed dataset. No preview
claims an encoded native byte size or a transactional snapshot.

## Verification

The focused Storage suite contains four integration/adapter tests for SDK/agent
delivery, privacy before transport, reads/missing values, stale listings, ownership,
disposal, cancellation, provider failures, modern reads and disabled isolation.
`pnpm test:storage-desktop` runs one Electron workflow covering pagination/search,
on-demand reads, raw/JSON inspection, copy guards, concurrent app changes, missing
keys, Back/focus, both themes and zoom.

`BKB_ANDROID_SERIAL=emulator-5554 pnpm test:storage-native <fixture>` reuses one
scenario in `rn-070`, `expo-058` and `rn-062`. It seeds 1,005 real AsyncStorage keys,
verifies the 1,000-key bound, Unicode, JSON, large and redacted values, then exercises
a project-defined failure/slow provider, cancellation, app-side changes and reload
isolation. An application-side audit checks every seeded value before reload to
verify that inspection introduced no writes. Test keys are removed and original
source/configuration hashes restored. These Android runs do not verify iOS or every
intermediate RN minor. Exact evidence is recorded in VALIDATION.md and compatibility.
