# Image requests in Network (Android)

Network shows the requests that image libraries make, next to `fetch` and XMLHttpRequest, with the
facts a developer needs to debug one image: what was downloaded, how big it is, how long it
took, what the library did with it. BKB does not display the image (decision O6 in the
[plan](NETWORK-IMAGES-PLAN.md)): open the full URL in the row header with `curl` or a browser.
Android only for now; iOS reuses the same desktop and protocol pieces later. Images became a part
of Network when the Images tab was removed ([decision 0011](decisions/0011-network-images-replace-images-tab.md)).

How it is built is in [NETWORK.md](NETWORK.md) (Android native HTTP, image library adapters, the
Gradle plugin) and [NATIVE.md](NATIVE.md) section 9. This page is the guide for people using it.

## What you see

**Request type.** `All | Fetch/XHR | Image` above the table, with a count per segment over every
reported row. `Fetch/XHR` is transport `fetch` or `xhr`; `Image` is an image row (below); a row can
be in both, because a `fetch` that returns an image is still a `fetch`. `All` also holds native
requests that are neither.

**Image row.** A row is an image row when the first of these holds: the native capture marked it
(`hint: image`, or it read image details), an image library reported the load, the response
`content-type` starts with `image/`, the request `Accept` starts with `image/`, or, only while no
response exists yet and the request names no `Accept`, the URL path ends in an image extension.
The transport does not matter.

**Table.** `Size` is the response body size when known, else the bytes the native layer counted,
else `-`. It is what the app read, not the wire size of a compressed body. `Time` on a native image row runs from the request
start to the last body byte; on a JavaScript `fetch` it ends at the headers. `Type` of a native
image row is its format (`png`, `jpeg`, `webp`).

**Detail.** An image row shows a facts block above the Response and Request tabs. Every value
says what it measures and an unknown one reads `Unavailable`, never zero.

| Fact              | What it is, and its scope                                                                                                                                           |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Format            | JPEG, PNG, GIF, WebP, AVIF, HEIC or BMP, read from the first bytes of the body (SVG from the content type). Not decoded.                                            |
| Natural size      | Width and height from the file header. Missing when the header does not hold them.                                                                                  |
| Animated, Alpha   | From the header, when it says. Left out otherwise.                                                                                                                  |
| File size         | Bytes the app read from the body. An app that closes the body early reports a little more than it used.                                                             |
| Decoded in memory | The library's measurement (`allocationByteCount`: Glide and Coil) or, labelled as an estimate, width x height x 4 bytes from the natural size. Fresco reports none. |
| Shown at          | The size the library loaded the image for, only when the library knew it (Glide and Coil: pixels; Fresco: its `ResizeOptions`).                                     |
| Oversize          | Shown only with `Shown at`, when the image is at least 1.1 times larger in one dimension than shown: how many times the pixels it decodes.                          |
| Library           | The image library and its version, when an adapter reported the load.                                                                                               |
| Served from       | `Network`, `HTTP cache` or `Not modified`, from OkHttp's cache. A library's own memory or disk cache is not an OkHttp cache.                                        |
| Cache policy      | A summary of `Cache-Control`, `Expires`, `Age` and validators in the response headers.                                                                              |
| Protocol          | The HTTP version OkHttp negotiated.                                                                                                                                 |
| Redirects         | Each hop with its status (up to 10).                                                                                                                                |
| Time to headers   | Request sent to the response headers.                                                                                                                               |
| Time to last byte | Request start to the last body byte. Not a DNS, TLS or server split.                                                                                                |

The Body area says "Binary image, not shown". Request and response headers are listed as the app
sees them: the request headers are the ones the app (or the library) set, because OkHttp adds
`Host` and similar later. Values are shown as sent, `Authorization` included (decision 0009).

**Coverage.** The SDK reports one coverage entry per image library it detected, for example
`Fresco 2.6.0: Hooked.`, and `networkRows` counts the library reports that matched no request
(loads served from a library cache, or from a client without BKB's interceptor). The desktop shows
neither (owner decision, 2026-12-06), and those loads never become rows.

## Setup

| Project                                                                                               | What to do                                                                                                                                                              |
| ----------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| React Native CLI, `<Image>`                                                                           | Nothing. The autolinked library puts an interceptor on React Native's shared OkHttp client, which Fresco uses.                                                          |
| React Native CLI, other libraries (Glide, Coil, Picasso, your own `OkHttpClient`) and library details | One line at the end of `android/app/build.gradle`, or `npx @bkbdev/cli init`, which adds it.                                                                            |
| Expo SDK 58                                                                                           | Nothing. `@bkbdev/core` applies the Gradle plugin through autolinking. Rebuild the development client after installing the SDK.                                         |
| React Native 0.62 (AGP 3.5.2)                                                                         | Nothing to add and nothing more to get: the plugin needs Android Gradle Plugin 7.2 or newer, prints one warning and skips, so the app stays at the shared-client level. |

The line:

```groovy
apply from: "../../node_modules/@bkbdev/core/android/bkb-instrument.gradle"
```

In a monorepo the path follows where `node_modules` is installed. Delete the line to undo it.
`npx @bkbdev/cli init` skips Expo and projects that pin an older AGP and prints the Kotlin form
for a `build.gradle.kts`. Expo also accepts the line; the second application does nothing.

What the plugin does, in short: in the debug build type only, it adds BKB's interceptor to every
`OkHttpClient` the app builds and hands the builders of Fresco, Glide, Coil and Picasso to BKB's
adapters, so loads carry the library name, version and, where the library knows them, target and
decoded size. It needs Android Gradle Plugin 7.2 and Gradle 7.4 or newer, and the Google Maven
repository the first time. It never fails a build: a problem becomes one warning. `release`,
`debugOptimized` and every other build type contain none of it. Turn it off with
`bkb.instrument=false` in `gradle.properties` (or `-Pbkb.instrument=false`), and the native layer
altogether with `nativeNetwork: false` in the Babel plugin options.

## Coverage and statuses

The SDK reads what is hooked when native capture starts and again after 5 and 20 seconds, because
Glide and Coil only build once the app loads its first image. Each detected library becomes one
entry named like `Fresco 2.6.0`, `Glide 5.0.5`, `Coil 2.0.0` or `Picasso 2.8`:

| State        | Entry status  | Meaning                                                                                                                                                         |
| ------------ | ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `hooked`     | `available`   | The adapter reported success. The reason can carry a caveat, for example Fresco 2 saying that a `RequestListener2` the app set on the same builder is replaced. |
| `degraded`   | `unverified`  | The build hook ran but the adapter failed, reported nothing or is limited by design; the reason says which.                                                     |
| `not-hooked` | `unavailable` | The library is present and nothing ran for it. The reason is the fix: apply the plugin (AGP 7.2 or newer), rebuild; or "no builder built yet": load an image.   |

A library is listed when the build-time asset or a class probe finds it, and `hooked` is claimed
only for what an adapter or the OkHttp hook reported. A `Native event queue` entry reports events
dropped because the queue (512 events) was full.

## Supported libraries

| Library                                     | Hook                                       | What loads carry                                                                                         | Status                                                                                                                             |
| ------------------------------------------- | ------------------------------------------ | -------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| React Native `<Image>`, Fresco 2.5 or newer | `RequestListener2` on the pipeline builder | URL, real start and end, `Shown at` from `ResizeOptions`, failure. No decoded size.                      | `hooked`. Loads from Fresco's memory or disk cache are skipped. Fresco before 2.5: `not-hooked`.                                   |
| expo-image, Glide 4.9 or newer              | `GlideBuilder.addGlobalRequestListener`    | URL, decoded size and memory, `Shown at` when the target answers at once, failure. Network loads only.   | `hooked`. Glide before 4.9: `not-hooked`. react-native-fast-image uses Glide but was not run.                                      |
| Coil 2                                      | `ImageLoader.Builder.eventListener`        | URL, real start and end, `Shown at` (pixels), decoded size from the bitmap, failure. Network loads only. | `hooked`. An `EventListener` the app set on the same builder is replaced.                                                          |
| Coil 3                                      | none                                       | OkHttp requests only.                                                                                    | `degraded`, "Coil 3: OkHttp level only". Coil 3's listener is an abstract class that a Proxy cannot implement.                     |
| Picasso 2                                   | `Picasso.Builder.listener`                 | OkHttp requests, plus failures (URL and error).                                                          | `degraded` by design, "Picasso: failures reported, OkHttp level for the rest". An app-set listener is kept and the status says so. |
| Picasso 3                                   | none                                       | OkHttp requests only.                                                                                    | Not detected and not hooked (its package is `com.squareup.picasso3`); no coverage line.                                            |

Every library is reached by name through a `java.lang.reflect.Proxy` over its own listener
interface: no compile-time dependency, no change to loading, sizes, caching or requests. A
request that reaches OkHttp is captured whatever the library, so a library with no adapter still
shows its rows with the facts above, only without library details.

## How an image request joins its library report

An adapter reports each load as a separate `image-load` event. The desktop attaches it to the
HTTP row with exactly the same URL whose time span overlaps, earliest unclaimed row first. Glide
and Picasso report only the end of a load, so BKB assumes it started up to 10 seconds earlier for
the join only. Two loads of one URL at the same moment can swap their library details.

## Limits

- Requests that React Native's networking module makes (JavaScript `fetch`, XMLHttpRequest, and an
  `Image` fetched that way) are tagged with an integer id and reported once, by the JavaScript
  hook. A JavaScript `fetch` of an image is an image row, but it has no sniffed format or size
  and no `Size` (binary bodies are not read).
- A load served from a library's memory or disk cache makes no request and has no row (decision
  O3). Loading the same image again after the first run shows nothing, by design. Use a unique
  query string or clear the app data to see the request.
- Libraries that bypass OkHttp (`HttpURLConnection`, Cronet, `ImageDecoder` on a raw stream) and
  WebSockets are not captured.
- Requests made before the app's JavaScript has started and listened are not delivered.
- An image response without an image `Content-Type` (Metro's development server answers assets
  that way) shows under `All`, with no format facts, unless a library adapter reported the load.
- Facts come from the first 64 KiB of the body and from headers; nothing is decoded and no image
  is kept, shown or exported. Request headers are those the app set, not those OkHttp adds.
- Native events pass through a bounded queue of 512 (batches of 20 every 50 ms); each adapter
  reports at most 200 loads per second. What is refused is counted in the coverage entries.
- Android Gradle Plugin 7.2 and Gradle 7.4 or newer for the plugin. RN 0.62 stays at the
  shared-client level.
- Expo: verified on SDK 58 only; whether earlier SDKs read the `gradlePlugins` entry is
  unverified, and there the one-line route applies. Expo Go is not supported.
- Release builds contain none of this: the library is an empty stub outside `debug`, which
  `pnpm test:release-noop` checks on RN 0.70 and Expo 58 (last run for BKB-229; the later changes
  touch debug sources only).
- What ran on which device and what did not is in
  [compatibility/network-images-verification.json](../compatibility/network-images-verification.json).

## Troubleshooting

The desktop does not show the coverage lines (owner decision, 2026-12-06). The SDK still sends
them as the `coverage` event on the `bkb.network` channel; the reasons below are what those
entries say.

- **No rows, or no image rows, for an app that loads images.** Check, in this order: a debug
  build; the image was not already cached (clear the app data or add a unique query); the library
  goes through OkHttp; the app's JavaScript had started; `nativeNetwork` is not `false`.
- **A coverage line says "The BKB Gradle plugin did not run".** Add the `apply from` line (or run
  `npx @bkbdev/cli init`), check the Android Gradle Plugin is 7.2 or newer, then rebuild the debug
  app. On Expo, rebuild the development client.
- **A line says the library has not built its loader yet.** Glide and Coil build on first use:
  load an image.
- **A line says "OkHttp level only".** That is the library's limit (Coil 3, Picasso 3, Picasso 2
  with its own listener), not a setup problem.
- **A row's `Library` is missing but the row exists.** The load was not reported by an adapter:
  the library has none, the adapter is not hooked, or it reported only failures (Picasso).
- **"N image loads reported by an image library matched no request".** Those loads came from a
  cache or through a client without BKB's interceptor.
- **The debug build fails after applying the plugin.** Set `bkb.instrument=false` to confirm the
  plugin is the cause, then report the Gradle and AGP versions. A first build needs the Google
  Maven repository.
- **Expo shows only JavaScript requests.** The development client was built before the SDK that
  registers the native module through Expo's autolinking; rebuild it.
