# Images and image loads

Images supports development-only automatic JSX instrumentation for RN Image,
ImageBackground and Expo Image, with explicit wrappers as a limited fallback.
Both paths use public callbacks; neither patches React internals, DevTools hooks,
fetch/XHR or native image libraries. Native evidence covers the three approved Android
fixtures only. All other RN minors, iOS and other Expo Image versions remain unverified.

## Automatic setup

There is nothing to set up. `@bkb/core/babel` (the Babel plugin from the two-step setup)
routes named or aliased RN `Image`, `ImageBackground` and `expo-image` JSX through
automatic wrappers in development, and `@bkb/core/register` opens an Images connection
named `<app> Images` for the providers it finds installed. Switch it off with
`images: false` in the Babel options.

The plugin transforms JSX using named/aliased RN Image/ImageBackground imports and
named/namespace Expo Image imports. RN namespace and default-namespace member access is
also supported. Shadowed local bindings, type-only imports, dependency files and files
outside the project root are excluded. Production Babel transforms emit no automatic
helper, and the Images runtime does not start in release builds. Use an app-specific
Expo development build for Expo Image; nothing native is added. Refs, original imports
and static APIs on the original Image stay untouched.

### Explicit registration (advanced)

Projects that do not use the Babel plugin can still register the wrappers by hand. Add
`[require.resolve('@bkb/core/images/babel'), { root: __dirname }]` to the Babel plugins
and register once before the first render:

```tsx
import { PixelRatio, Platform } from 'react-native';
import { createImageDiagnostics } from '@bkb/core/images';
import { installAutomaticImages } from '@bkb/core/images/automatic';
import configuration from './bkb.config.json';

const images = createImageDiagnostics(
  { ...configuration, enabled: __DEV__ && configuration.enabled },
  [
    {
      providerId: 'react-native-image',
      version: '0.70.15', // Use the installed RN version.
      platform: Platform.OS === 'ios' ? 'ios' : 'android',
      instrumentation: 'babel-jsx',
    },
  ],
);
const releaseAutomaticImages = installAutomaticImages(images, {
  pixelRatio: PixelRatio.get(),
});
```

For Expo Image add a provider with providerId `expo-image`, the installed version and
`instrumentation: 'babel-jsx'` to the same array.

Module evaluation can create automatic component types before registration; their
integration owner is captured at first mount. Install before that first mount. Late
setup does not remount existing images or force extra loads; those mounts stay
unobserved until the app is reloaded/remounted with correct setup. Stop capture or
call images.disconnect() to end active observation. Releasing automatic registration
alone only clears the owner for future mounts. Only one active automatic diagnostics
owner is supported per JS realm; one connection can register both image providers.

Coverage is **transformed application JSX**, not every app-wide image operation.
Dynamic require/createElement, re-export/custom component aliases, dependency components,
third-party libraries and prefetch are not automatically observed. Keep the explicit
wrapper below for those cases. Do not wrap an already automatically tracked JSX
component again. Provider UI distinguishes configured Babel capture from wrappers.

The pre-release image wire contract remains diagnostics version 1 with additive
optional instrumentation/displaySize/pixelRatio fields. Use SDK and desktop artifacts
from the same build; older strict receivers may reject new finish fields. No mixed-build
compatibility promise is made. Existing wrapper setup remains supported.

## Explicit wrappers (advanced fallback)

Install the packed `@bkb/core` in the application. The generic logging entry remains
independent of React and native modules. `@bkb/core/images` supplies the connection
and lifecycle observer; `@bkb/core/images/react` supplies the optional React wrapper.
Physical package entries also support Metro versions that predate package exports.
React is an optional peer supplied by the app; BKB does not bundle a second React.

Create the integration once in development setup, outside component rendering:

```tsx
import { Image, ImageBackground, Platform } from 'react-native';
import type { ImageProps, ImageBackgroundProps } from 'react-native';
import { createImageDiagnostics } from '@bkb/core/images';
import { createTrackedImage } from '@bkb/core/images/react';
import configuration from './bkb.config.json';

export const images = createImageDiagnostics(
  { ...configuration, enabled: __DEV__ && configuration.enabled },
  [
    {
      providerId: 'react-native-image',
      version: '0.70.15', // Use the application's installed RN version.
      platform: Platform.OS === 'ios' ? 'ios' : 'android',
    },
  ],
);
export const DebugImage = createTrackedImage<ImageProps, Image>(Image, images);
export const DebugBackground = createTrackedImage<ImageBackgroundProps, ImageBackground>(
  ImageBackground,
  images,
);
```

Use the wrappers in place of those components. Source objects, style, children,
refs and application callback arguments/receiver/return values are forwarded.
Application callback exceptions propagate unchanged. Static functions such as
`Image.getSize` stay on the original component. Wrappers are created outside render
so their identity remains stable. Explicit generic parameters preserve the app's
component prop/ref types, including older React declarations.

The Images connection appears as its own authenticated SDK runtime. Give
`configuration.app.name` a recognizable name, optionally ending in `images`.
In BKB, select its project and that exact App / runtime, choose the provider, then
start capture. All-runtime selections cannot start Images capture. SDK identities
are not evidence of a Metro endpoint, device, native process or installed binary.
The device/Metro selectors filter existing bindings; BKB does not invent a binding.

Repeated identical initialization reuses a connection across Fast Refresh. Up to
eight configurations are retained per JS realm; creating a ninth disconnects the
oldest. Call `images.disconnect()` when the integration owner ends or before changing
configuration. Reconnect registers a new capture context and requires Start again;
queued image observations are not replayed. With `enabled: false`, no socket opens,
provider configuration is not inspected and component source descriptors are not read.

## Expo Image

Use an app-specific Expo development/native build, prebuild/CNG or bare workflow.
Expo Go is unsupported. Install the Expo-compatible `expo-image` in that app and
rebuild its binary when introducing the native dependency. BKB does not add a native
module or change Metro/Babel configuration for Images.

Include a separate provider with the installed expo-image version:

```tsx
import { Image as ExpoImage } from 'expo-image';
import type { ImageProps as ExpoImageProps } from 'expo-image';

// Add this to the provider array when creating the same images connection:
// { providerId: 'expo-image', version: '58.0.18', platform: 'android' }
const DebugExpoImage = createTrackedImage<ExpoImageProps, ExpoImage>(
  ExpoImage,
  images,
  'expo-image',
);
```

The pinned native acceptance target is expo-image 58.0.18 with Expo 58.0.26 and
RN 0.88.1. Other Expo Image generations remain unverified. The public callback
adapter has no dependency on private Expo image internals.

## Measurements and lifecycle

Each observation carries the authoritative authenticated workspace/runtime, provider
instance, capture, component instance, source revision and load identity. Starting
capture observes future load starts; an already-loaded image is not reloaded to
populate history. A repeated React render alone does not count as another image load.

A load settles once as succeeded, failed, incomplete or confirmed cancelled.
Success/error/load-end callbacks cannot produce duplicate terminal outcomes.
Source replacement and unmount settle an unfinished load as incomplete with different
reasons. They do not prove that the native loader cancelled network work. Capture
stop, disconnect and detected event loss also settle unfinished loads as incomplete.
These callback adapters never claim confirmed cancellation.

Display dimensions are logical pixels observed through the original component's
onLayout callback before load completion; later/unobserved layouts remain unavailable.
DPR is app-reported through automatic setup (or bkbPixelRatio on an explicit wrapper).
Natural size versus display × DPR coverage is shown only when all three are known;
it does not estimate decoded memory, compression savings or network work.

Duration is elapsed provider time between observed start and terminal callback,
using a monotonic clock when available. It is not network-only time, decode time,
GPU time or memory usage. Natural dimensions come only from observed success data.
A source's size declaration is not substituted for measured dimensions.

| Field                             | RN Image / ImageBackground                                        | Expo Image                     |
| --------------------------------- | ----------------------------------------------------------------- | ------------------------------ |
| Lifecycle / natural dimensions    | Observed public callbacks                                         | Observed public callbacks      |
| Progress bytes                    | Conditional iOS callback; unavailable on Android/unknown platform | Observed loaded/total values   |
| Cache                             | Unavailable                                                       | Observed memory/disk cacheType |
| Encoded file bytes                | Unavailable                                                       | Unavailable                    |
| Display dimensions / DPR          | Observed layout before finish; optional app-reported device ratio | Same                           |
| Prefetch / confirmed cancellation | Not observed                                                      | Not observed                   |

RN Android callbacks can report normalized progress (for example 10000/10000),
which is not a file-byte measurement. BKB forwards that callback to the app but
does not publish it as bytes. Expo cacheType `none` does not prove a network request;
BKB leaves the cache field unavailable. Unknown values are never replaced with zero.

Source candidates are labelled as candidates; no individual URI is guessed. Public
callbacks cannot prove every late native event belongs to the newest source on a
reused view. Where a success event supplies a different URI, it is ignored for
tracking while the original app callback still runs. Other ambiguous native races
remain a limitation of callback-based observation.

## Desktop history, source and thumbnails

The Images panel supports provider selection, start/stop, Clear, source/outcome
search, 50-row pages, details, repeated-load sorting and longest-duration sorting. Counts describe retained
observations grouped by the sanitized source label. Different signed URLs, local
files or candidate sets can share a label; counts are not unique HTTP requests or
content hashes. Navigating away or changing the selected context stops its capture,
including a start still awaiting acknowledgement.

Set an optional `bkbSource={{ file: 'src/Avatar.tsx', line: 24, column: 5 }}` on a
wrapper to enable Open image source. The metadata is removed before forwarding native
props. Desktop lookup uses the stored load ID, canonicalizes the path inside the
registered application and uses the configured editor. Arbitrary renderer paths,
escaping symlinks and invalid locations cannot be opened. Automatic JSX source metadata identifies the transformed usage line; dynamic/wrapper
source metadata remains explicit. Paths outside the application root are not opened.

URI credentials, queries and fragments are removed before transport. Header values,
native error text and inline image payloads are not sent as labels. Local device
paths are replaced by a generic label. Paths inside remote URLs may still contain
application data; enable capture only for sources appropriate for this development
session. Redacted labels do not retain hidden copyable source text.

Thumbnails are absent by default. An app may explicitly pass `bkbThumbnail` containing
an already-available small PNG data URL; generating/fetching that thumbnail is not
part of BKB instrumentation. The agent accepts at most 8192 characters, validates
PNG signature/IHDR dimensions up to 256×256 and excludes animation. The renderer
only displays these inline bytes. It never fetches a remote URL or reads a device
file to construct a thumbnail. App owners control whether thumbnail content may be
sent. Invalid/unavailable thumbnails remain unavailable.

## Resource ownership and limits

- At most 16 registered image providers in the agent. Idle/disconnected entries may
  be evicted; a running/pending capture is never evicted to admit another provider.
- At most 200 retained loads or 256 KiB of load JSON per provider. Old loads are
  evicted first, with a visible count. History is in memory and has Clear; no export
  or cross-restart persistence exists.
- Capture acknowledgements expire after five seconds; expiry rejects late replies
  and sends a matching cancellation to the SDK. Stop invalidates incoming events
  immediately. Sequence gaps are disclosed separately from history eviction.
- SDK observations are sent without an offline replay queue. A 64 KiB buffered socket
  threshold and 16000-character frame budget drop observations under pressure.
  `getDroppedEventCount()` reports producer drops; the agent reports observed sequence
  gaps. Trailing drops without a later event may not be visible in the desktop count.
- A five-second application-level heartbeat requires JS participation. An old or
  unresponsive JS runtime is disconnected after a missed response (about 5–10 seconds).
  Native WebSocket ping/pong alone cannot prove JS is alive. JS suspension/backgrounding
  can therefore end a capture; resume/reconnect requires Start again.
- Stop releases capture state while the provider connection remains registered.
  Disconnect/replacement/removal release the corresponding timers, requests and socket
  ownership; unmount releases observer subscriptions. Image history contains no captured image bodies
  except explicit bounded thumbnails.

## Verification

`pnpm test:images-desktop` checks real Electron/SDK delivery, source editor execution,
paging, search, visual row thumbnails, display/DPR evidence, capture cleanup, both themes, 14px text, narrow layout
and 200% zoom. `BKB_ANDROID_SERIAL=<serial> pnpm test:images-native <fixture>` starts
owned local servers and uses the fixture's pinned Node toolchain. It compares native
callback counts, refs, results, controlled HTTP request counts, cache observations
and reload isolation using automatically transformed JSX. It restores Babel/scenario
and app/package/lock/Metro configuration hashes and removes owned processes/ADB maps.
`pnpm test:images-babel` checks transformed code execution, production/dependency
exclusion, import aliases/namespaces, shadowing and static API preservation through
each fixture’s installed Babel toolchain. [Automatic image evidence](../compatibility/images-automatic-verification.json) records exact inputs.

Native fixture scope remains exactly RN 0.70.15, Expo 58.0.26 / RN 0.88.1 and RN 0.62.3.
Evidence and gaps are recorded in [VALIDATION.md](VALIDATION.md) and the compatibility
record. Passing three Android configurations does not establish every RN minor,
iOS, physical-device, other image-library or Expo Go support.

Public API references: [RN Image](https://reactnative.dev/docs/image),
[Expo Image](https://docs.expo.dev/versions/v58.0.0/sdk/image/).
