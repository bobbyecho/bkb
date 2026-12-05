# Network image capture (Android first), Image filter, Images tab removal

Status: implemented through phase 7, see TODO (BKB-224 to BKB-232). Owner-approved on 2026-12-06
with the decisions in section 14. The user guide is [NETWORK-IMAGES.md](NETWORK-IMAGES.md); this
file stays the design record and section 15 lists where the build differs from it.
Read first: AGENTS.md, DESIGN.md, docs/ENGINEERING.md, docs/TYPESCRIPT.md, docs/NATIVE.md,
docs/NETWORK.md, docs/NETWORK-DETAIL-PLAN.md and decision 0009 (values are shown as captured).

## 1. Goal

1. Network shows image requests made by native image libraries, with the facts a developer needs
   when debugging an image. BKB does not display the image itself (decision O6).
2. The Android plugin detects the image libraries installed in the app (Fresco, Glide, Coil,
   Picasso and what builds on them) and treats each as an adapter. No developer code.
3. Network gets a type filter: `All | Fetch/XHR | Image`.
4. The Images tab and everything behind it are removed.
5. Android only. iOS comes later and reuses the protocol and desktop pieces (section 12).

Out of scope: image preview or thumbnails of any kind, rows for loads served from a library's
memory or disk cache (no HTTP request exists, decision O3), profiling, export or persistence,
iOS native code, changes to Asset Explorer or the element inspector's image preview.

## 2. What exists today (verified in the repo)

| Area               | Fact                                                                                                                                                                                                                                            |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Android library    | `packages/sdk/android`, autolinked, real code only in `debug`. Wraps RN's `OkHttpClientFactory` so one interceptor sees RN's shared client (RN `Image`/Fresco).                                                                                 |
| Interceptor limits | Metadata only, ends at headers, no request or response headers, skips requests tagged with an `Integer` (the JS hook owns them), 100 events per second, one bridge emit per event.                                                              |
| URL handling       | `BKBNetworkInterceptor.safeUrl` strips query, fragment and user info. This contradicts decision 0009 and breaks signed image URLs. Fixed in phase 4.                                                                                            |
| Blind spots        | Clients not built from RN's factory: Glide's OkHttp integration (expo-image, react-native-fast-image), Coil, Picasso and any app-owned `OkHttpClient`. Confirm for expo-image in spike S2.                                                      |
| Wire               | `NetworkEvent` v1 (`packages/protocol/src/network-provider.ts`), transports `fetch`, `xhr`, `android-okhttp`.                                                                                                                                   |
| Desktop Network    | `Network.tsx` (status select, sort select), `NetworkDetail.tsx` with Response and Request tabs.                                                                                                                                                 |
| Fixtures           | RN 0.62 (AGP 3.5.2, Gradle 6.0.1, Fresco 2.0.0), RN 0.70 (AGP 7.2.1, Gradle 7.5.1, Fresco 2.6.0 as resolved), Expo 58 (Gradle 9.4.1, Fresco 3.7.0, expo-image with Glide 5.0.5 and OkHttp 4.9.2). Coil and Picasso came with phase 0 (BKB-224). |
| Next task id       | BKB-224 (TODO.md ends at BKB-223).                                                                                                                                                                                                              |

## 3. Decisions in this plan

**D1. An image is a classification, not a new transport.** Rows keep their transport. A row is an
image row when, in this order: the capture marked it (`hint: 'image'`), the response `content-type`
starts with `image/`, the request `Accept` starts with `image/`, or (only while no response exists
yet and nothing else is known) the URL path has an image extension. One function in
`packages/protocol` owns this (`isImageRow`), used by the desktop filter and the detail pane.
JS `fetch`/XHR calls that return images are image rows too.

**D2. Filter semantics.** `Fetch/XHR` = transport `fetch` or `xhr` (as in Chrome, an image fetched
through `fetch` stays in it). `Image` = `isImageRow`. A row can be in both. `All` includes native
non-image requests, which neither of the other two shows.

**D3. Capture is layered, so the app works at every level of support.**

| Layer | What it needs                              | What it adds                                                                                         |
| ----- | ------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| L0    | Nothing (today's autolinked library)       | RN shared OkHttp client: RN `Image`/Fresco, with the new interceptor v2 data.                        |
| L1    | Debug-only Gradle bytecode instrumentation | The same interceptor on every `OkHttpClient.Builder.build()`: Glide, Coil, Picasso, expo-image, any. |
| L2    | L1 plus a detected library                 | Adapter hooks: library name and version, target size, decoded size, failures.                        |

Rejected: runtime reflection into library singletons (breaks per library version) and a device
proxy (not native instrumentation, needs certificates).

**D4. Instrumentation inserts calls, it never compiles against image libraries.** An ASM
`AsmClassVisitorFactory` (AGP 7.2 or newer) rewrites a small set of methods in debug variants:

- The constructor `okhttp3.OkHttpClient(OkHttpClient$Builder)`: add BKB's interceptor once (skip
  when present). It is the constructor, not `Builder.build()`, because Coil 2's default client is
  `new OkHttpClient()` and never calls `build()` (spike S2, docs/NETWORK-IMAGES-SPIKE.md).
- `ImagePipelineConfig$Builder.build()` (Fresco), `GlideBuilder.build(Context)` (Glide),
  `ImageLoader$Builder.build()` (Coil 2 and 3), `Picasso$Builder.build()` (Picasso).

The inserted calls are `BKBHooks.okHttpClientBuilder(builder)` (the constructor) and
`BKBHooks.adapterBuilder(id, builder)` with `id` one of `fresco`, `glide`, `coil` or `picasso`;
`GlideBuilder.build` is matched by name because its descriptor differs between 4.x and 5.x. The
helpers live in BKB's library (`BKBHooks`, a public final debug class) and hand the builder to
the adapter registry, so BKB's source never references Fresco, Glide, Coil or Picasso types and
adapters use `java.lang.reflect.Proxy` or name-based access over the library's own interfaces.
Every helper catches everything; a failed hook marks the adapter degraded and never breaks the
app's build or run. The transform is limited to those class names (cheap `isInstrumentable`) to
keep debug build time flat, passes the package version and a hash of the plugin source as an
`@Input` parameter (Gradle keys its cached transformed jars on it), and emits its call before the
method's first instruction so it coexists with expo-dev-launcher's transform. Picasso 3
(`com.squareup.picasso3`) is not hooked: Picasso is OkHttp level only.

**D5. Detection is two-step and reported honestly.**

1. Build time: the plugin reads the variant's resolved runtime dependencies (a provider on the
   resolution result, so nothing resolves while the build is configured), finds known artifacts
   and versions, and writes a generated debug-only asset `bkb-native-images.json`
   (`{libraries: [{id, version, artifact}], okhttp}`).
2. Run time: `BKBNetwork.getCoverage()` combines that asset, `Class.forName` probes and the adapter
   registry's statuses into `{libraries: [{id, version, detected, state, reason}], okhttpHooked,
dropped}` with `state` one of `hooked`, `degraded` or `not-hooked`. `hooked` is only what an
   adapter reported (or, for Picasso, the OkHttp constructor hook having run); a library that is
   present but not instrumented (plugin not applied, AGP too old) is `not-hooked` with the
   one-line fix. The JavaScript side turns each entry into a `NetworkCoverage.apis` entry such as
   `Fresco 2.5.0` (`available`, `unavailable` or `unverified`) and reads the report again after
   5 and 20 seconds, because Glide and Coil build lazily.

**D6. No image display, and the cost of facts stays tiny.** Image facts come from the first bytes
of the body, not from decoding. The body tap copies at most the first 64 KiB of an `image/*`
response (and only counts bytes for the rest). There is no `BitmapFactory`, no worker thread, no
base64 and no body frames for images. The detail pane shows "Binary image, not shown" in the Body
area; the developer can use the shown URL with curl.

**D7. Pure-Java sniffing.** Format, natural width and height, animation and alpha come from
those bytes (PNG IHDR, JPEG SOF, GIF header, WebP VP8/VP8L/VP8X, AVIF `ispe`, HEIC), so they are
JVM-testable and need no Android classes. When the header is not recognised the fields stay
unavailable.

**D8. Adapter events only enrich HTTP rows.** An adapter reports a load (URL, library, target
size, decoded size, error) as a separate `image-load` event. The pure `networkRows` projection
attaches it to the HTTP row with the same URL whose time span overlaps (earliest unclaimed
match). An adapter event with no matching row (a memory or disk cache hit, or a missing
interceptor) is dropped and counted in coverage, never shown as a row.

## 4. What the developer sees

```
Network   [ All | Fetch/XHR | Image ]  search            status v   sort v   pause  clear
Method  URL                                    Status     Size     Duration
GET     cdn.example.com/p/123.jpg?w=400        200        182 KB   212 ms
GET     cdn.example.com/p/124.webp             200        64 KB    98 ms
```

Image row detail (a new facts block above the Response | Request tabs; other rows unchanged):

```
GET  200                                               [Copy as v]  [x]
cdn.example.com/p/123.jpg
?w=400&sig=...                                  (full URL, nothing cut)
Duration 212 ms   Time 8:49:05 PM   Transport okhttp   Library Glide 5.0.5
--------------------------------------------------------------------
Image   Format JPEG         Natural 1200 x 900      Animated no     Alpha no
        File size 182 KB    Decoded in memory ~4.1 MB (width x height x 4, estimate)
        Shown at 400 x 300 px   Oversize 3.0x: decodes 9x the pixels shown.
Load    Cache none (no store header)   Protocol h2   Redirects 0
        Time to headers 88 ms   Time to last byte 212 ms
Cache   Cache-Control public, max-age=3600   ETag "a1"   Age 120 s   Cacheable 1 h
--------------------------------------------------------------------
[ Response ]  Request            Headers 14 (open by default, as today)
Body   Binary image, not shown.
```

Every number states its scope in a caption or tooltip: "Duration" is elapsed time at the
interceptor, not a DNS/TLS/server split; "Decoded in memory" is an estimate from natural size
unless the adapter reported the bitmap's real `allocationByteCount`, and the label says which;
"Shown at" exists only when an adapter knew the target size. Unknown is "Unavailable", never zero.

## 5. Data model (additive, version stays 1)

Pre-release rule from the old Images doc still applies: SDK and desktop come from the same build.

`NetworkEvent` (both phases) gains optional `hint?: 'image'`. End events gain:

- `bytes?: number`: body bytes the app read (not the wire size when the server compressed).
- `ttfbMs?: number`: request sent to headers. `durationMs` becomes request start to last byte
  (`boundary: 'load'`) for tapped native requests and stays `headers` for the rest.
- `protocol?: string`, `redirects?: Array<{ url: string; status: number }>`,
  `httpCache?: 'network' | 'cache' | 'conditional'` (from OkHttp `networkResponse` and
  `cacheResponse`).
- `image?: ImageDetails`.

```ts
interface ImageDetails {
  mime?: string;
  format?: 'jpeg' | 'png' | 'gif' | 'webp' | 'avif' | 'heic' | 'bmp' | 'svg' | 'unknown';
  width?: number; // natural, from the file header
  height?: number;
  animated?: boolean;
  hasAlpha?: boolean;
}
```

Adapter data lives in its own event (name `image-load` on the `bkb.network` channel):
`{ url, startedAt, endedAt, library: { id, version? }, target?: { width, height },
decoded?: { width, height, bytes }, error? }`, merged by D8 into the row as
`row.load` for the desktop. `decodedBytes` on screen is `decoded.bytes` when measured, else the
estimate.

### 5.1 Native bridge contract (Android to JS)

Both the Java side (phases 4 to 7) and the JS side (phase 2) follow this. The bridge event name
stays `bkbNetwork`. Its payload is a batch: `{ "batch": [ item, ... ] }` (at most 20 items). The JS
parser also accepts a single item object, as the current library emits.

An item is either a network event or an adapter event.

Network event (JSON keys; omit what is unknown, never send zero for unknown):

- common: `phase` (`start` or `end`), `requestId` (string), `timestamp` (epoch ms), `method`,
  `url` (full, at most 2048 chars), `hint` (`image` when known at start), `requestHeaders`
  (object of strings).
- end only: `outcome` (`response`, `error`, `abort`), `status`, `durationMs` (request start to last
  byte), `ttfbMs`, `bytes`, `boundary` (`headers` or `load`), `protocol`, `httpCache` (`network`,
  `cache`, `conditional`), `redirects` (array of `{url, status}`), `responseUrl`, `redirected`,
  `responseHeaders` (object of strings), `image` (`{mime, format, width, height, animated,
hasAlpha}`).

Adapter event: `{ "kind": "image-load", "url", "startedAt", "endedAt", "library": {"id", "version"},
"target": {"width", "height"}, "decoded": {"width", "height", "bytes"}, "error" }`, with
`library.id` one of `fresco`, `glide`, `coil`, `picasso`, `other`.

Header objects follow the shared caps (32 names, 128 characters per name, 256 per value).

Header normalization reuses `packages/sdk/src/network/privacy.ts`. The shared cap of 16 header
names is raised to 32 for both the JS and native paths, one constant.

Coverage reuses `networkCoverageSchema.apis` (at most 16 entries): one entry per detected
library, for example `Fresco 2.5.0: hooked`, `Glide 5.0.5: detected, OkHttp level only`, plus the
count of adapter events that matched no row.

## 6. Native design (Android)

Owner files: `packages/sdk/android/src/debug/java/dev/bkb/network/` (real code);
`src/release` and `src/debugOptimized` stay empty stubs. New debug classes:

| Class                            | Owns                                                                                                                                                                                                       |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `BKBNetworkInterceptor` (extend) | Application interceptor (outermost, sees the final response and redirect chain). Full URL, headers, protocol, cache status, body tap, one start and one end event.                                         |
| `BKBBodyTap`                     | Forwarding source: counts bytes, keeps the first 64 KiB only for `image/*`, settles once on EOF, close or error (idempotent).                                                                              |
| `BKBImageProbe`                  | Pure-Java header sniffing (D7). No Android classes, JVM-testable.                                                                                                                                          |
| `BKBEventQueue`                  | Bounded queue (512), batches up to 20 events per bridge emit every 50 ms. Replaces the 100 per second cap, which would drop events while scrolling an image feed. Drops are counted and shown in coverage. |
| `BKBHooks`                       | Static entry points for inserted calls (D4). Idempotent, never throws.                                                                                                                                     |
| `adapters/*Adapter`              | One class per library behind `interface BKBImageAdapter { id(); isAvailable(); version(); install(Sink); }`, registered in `BKBAdapters`.                                                                  |

Rules that follow AGENTS.md ("explicit thread and resource ownership, idempotent cleanup,
bounded buffers, accurate measurement scope"):

- The tap adds only a copy of bytes the app already reads, at most 64 KiB per image response.
  There are no BKB-owned threads except the event queue's flush (one daemon thread, `stop()`
  idempotent).
- Body wrapping is skipped for `101`, `text/event-stream`, empty bodies and `HEAD`; those end at
  headers as today. A wrapper failure falls back to the untouched response.
- The duplicate rule stays: requests tagged with an `Integer` belong to the JS hook. JS image
  requests get their image facts from response headers only (no sniffed dimensions).
- Interceptor injection is idempotent and the factory wrapper from today stays as the L0 fallback.
- Library hooks use only listener or event APIs the library documents; none changes loading
  behaviour, sizes or caching.

### Adapter hooks (confirm in spike S2 per version)

| Adapter | Hook point                                                                  | Gives                                                                                        | Evidence                                         |
| ------- | --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| Fresco  | `ImagePipelineConfig$Builder.build()`: request listener plus image origin   | origin, failure, target size                                                                 | RN 0.62 (2.0.0), RN 0.70 (2.5.0), Expo (3.7.0)   |
| Glide   | `GlideBuilder.build`: `addGlobalRequestListener` (4.9+, also 5.x)           | model URL, resource and target size, failure. Covers expo-image and react-native-fast-image. | Expo 58 (Glide 5.0.5)                            |
| Coil    | `ImageLoader$Builder.build()`: event listener or interceptor (Coil 2 and 3) | size, failure                                                                                | RN 0.70 fixture with a `debugImplementation` dep |
| Picasso | `Picasso$Builder.build()`                                                   | Only if a clean documented hook exists; otherwise OkHttp level only and listed that way      | RN 0.70 fixture with a `debugImplementation` dep |

Image libraries that bypass OkHttp (`HttpURLConnection`, Cronet, `ImageDecoder` on a raw stream)
are not captured; coverage lists this gap.

## 7. Gradle delivery

Decided by spike S1 ([findings](NETWORK-IMAGES-SPIKE.md)): an autolinked library cannot register
the transform on React Native CLI projects (the app project is evaluated first), so one plugin
source ships in the package and reaches the build two ways.

- Source: `android/bkb-network-gradle-plugin` (an `AsmClassVisitorFactory`, the detection task and
  the registration, for the build type named `debug` only).
- React Native CLI: `android/bkb-instrument.jar`, built from that same source when the package
  is built (`scripts/build-gradle-plugin.mjs`, run by `pnpm build`, not committed, verified in
  the packed archive by `pnpm test:sdk`), applied by one line at the end of
  `android/app/build.gradle`: `apply from: "../../node_modules/@bkbdev/core/android/bkb-instrument.gradle"`.
  `packages/cli` init adds the line (idempotent; skipped for Expo and for a project that pins an
  older AGP; delete the line to undo it).
- Expo: `expo-module.config.json` with `android.gradlePlugins` and `android.name: "bkbdev_core"`.
  Autolinking includes the plugin source as a build and applies it; no app edit (verified on SDK 58).

AGP older than 7.2 (the RN 0.62 fixture uses 3.5.2) cannot run the instrumentation API. The
plugin prints one warning and skips; those projects stay at L0 and coverage lists each library
as not hooked with the fix. A legacy `Transform` implementation is not planned unless the owner
asks. `-Pbkb.instrument=false` (or `bkb.instrument=false` in `gradle.properties`) turns the plugin
off.

Release proof: `scripts/release-noop.mjs` asserts that release and `debugOptimized` dex hold only
the stub classes of `dev.bkb`, none of the inserted-call strings (`BKBHooks`, `okHttpClientBuilder`,
`adapterBuilder`) and no detection asset, that their `OkHttpClient` constructor has no BKB
reference, and that the debug APK has the hook call and the detection asset (so the checks are
not vacuous).

## 8. Images tab removal (phase 1, first commit)

Remove by deleting, then letting `pnpm typecheck` list leftovers. Before deleting a shared file,
grep its consumers: Asset Explorer (`asset-registration.ts`, `docs/ASSETS.md`) and the element
inspector (`inspector-image.ts`, `InspectionImage.tsx`) stay.

| Layer    | Remove or change                                                                                                                                                                                                                                                                              |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Desktop  | `Images.tsx`, `ImageBrowser.tsx`, `use-images.ts`, `main/images-ipc.ts`; `ipc.ts` registration; preload `imageAction`, `openImageSource`; `models.ts` types; `App.tsx`, `WorkspaceChrome.tsx` (view and nav item), `RuntimeTools.tsx`, `workspace-context.ts` (`PROVIDER_CAPABILITIES`).      |
| Agent    | `packages/agent/src/images/*`; `store.ts`, `identity-registry.ts`, `registry-capabilities.ts`, `sdk-server.ts`, `sdk-heartbeat.ts`, `target-capabilities.ts`, `index.ts`; the Images share of reload clearing (BKB-172).                                                                      |
| Protocol | `images-workbench.ts`, `image-provider.ts`, `image-source.ts` (if unused elsewhere), `diagnostics/images.ts` and its entries in `diagnostics/index.ts`, `messages.ts`, `capabilities.ts`, `ownership.ts`; `identity.ts`, `native.ts`, `index.ts`; `package.json` export `./images-workbench`. |
| SDK      | `src/images/*`, `images/` entry folders, `register.ts` (`startImages`), `babel.cjs` (`imageProviders`, automatic Images visitor, `images` option, expo-image detection), `package.json` exports and `files`, `scripts/build.mjs` entries, README.                                             |
| Tests    | `images-*.test.ts`, `images-harness.ts`; Images entries in shared fixtures (`diagnostic-fixtures`, `routing-harness`, `identity-registry`, `reload-clear`, `store` and similar).                                                                                                              |
| Scripts  | `images-*.mjs` (`images-automatic-setup`, `images-babel`, `images-desktop-smoke`, `images-native-probe`, `images-server`), `package.json` scripts `test:images-*`, fixtures' `ImageScenario.js` usage of the removed entries.                                                                 |
| Docs     | Move `docs/IMAGES.md` and `compatibility/images-*.json` to `docs/archive`; update AGENTS.md, PLAN, DEVELOPMENT-TOOLS, DESKTOP-DX, IMPLEMENTATION, EXPO, STATUS, UX-REDESIGN, DESIGN.md, README, CHANGELOG; mark the Images tickets in TODO.md as retired by decision 0011 (history stays).    |
| Decision | New `docs/decisions/0011-network-images-replace-images-tab.md`: supersedes the Images parts of decisions 0002 and 0007 (items 5 and 6: expo-image detection, `<app> Images` connection) and records the public API removal and the no-preview rule.                                           |

Public API break: `@bkbdev/core/images`, `/images/react`, `/images/automatic`, `/images/babel`
disappear from a published package (1.3.0). The Babel `images` option becomes ignored (unknown
options must not throw). The release is a major version, 2.0.0 (decision O1), cut with the
process in docs/RELEASE.md when the owner asks.

## 9. Desktop work

- Type filter: the existing `SegmentedControl` primitive, three segments with counts computed
  from unfiltered rows; filter state joins `NetworkFilter` and resets the selection like the
  others. Split `NetworkToolbar` and `Network` so every function stays at most 80 lines.
- Table: new `Size` column (all rows when known, `Unavailable` otherwise) and a `Largest first`
  sort.
- Detail: `ImageDetail` facts block built from `DetailFacts`, shown for image rows only. The
  Body area for image rows says "Binary image, not shown".
- Pure helpers in `apps/desktop/src/renderer/network-image.ts`: oversize ratio, cache policy
  summary from headers (`no-store`, `max-age`, validators), byte formatting. Each states its
  assumptions in a docstring and is unit tested.

## 10. Phases (one commit each, no push and no MR until the owner asks)

| Phase | Task id | Content                                                                                                                                                                       | Exit evidence                                                                                                                                |
| ----- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| 0     | BKB-224 | Spikes S1 to S3 (below), the Coil and Picasso trigger code in the RN 0.70 fixture. Findings in `docs/NETWORK-IMAGES-SPIKE.md`. No product code.                               | Written answers and measurements; go or no-go on L1 wiring.                                                                                  |
| 1     | BKB-225 | Remove the Images tab and SDK Images (section 8), decision 0011.                                                                                                              | typecheck, lint, format, build, vitest pass; grep finds no Images references outside archives.                                               |
| 2     | BKB-226 | Protocol and JS SDK: schema and types (section 5), `isImageRow`, header cap, native event parsing in `android.ts`, D8 join in `networkRows`.                                  | Unit tests: classification order, schema bounds, native event parsing, join (match, overlap, unmatched dropped and counted).                 |
| 3     | BKB-227 | Desktop: filter, Size column and sort, `ImageDetail`, coverage lines. Works from JS image responses and fake native events.                                                   | Unit tests for helpers and filter logic; owner checks the UI by hand (both themes, 200% zoom).                                               |
| 4     | BKB-228 | Interceptor v2: full URL fix, headers, body tap, probe, event queue, caps (L0 only).                                                                                          | JVM tests (MockWebServer): sniffers per format, tap settles once, caps, skip rules. Gradle debug and release assembly on the three fixtures. |
| 5     | BKB-229 | Gradle plugin: Builder injection, detection manifest, coverage, release proof.                                                                                                | Instrumented bytecode test on a sample jar; debug assembly on RN 0.70 and Expo; release-noop assertions extended.                            |
| 6     | BKB-230 | Adapters Fresco and Glide (hooks, join data, coverage, degraded states).                                                                                                      | Proxy-based unit tests per interface; hook presence in the built debug dex for RN 0.70 and Expo.                                             |
| 7     | BKB-231 | Adapters Coil and Picasso, checked on the RN 0.70 fixture.                                                                                                                    | Same as phase 6, plus a load seen on the OPPO phone.                                                                                         |
| 8     | BKB-232 | Docs (`NETWORK.md` and `NATIVE.md` updates, a new `docs/NETWORK-IMAGES.md`), TODO, compatibility record, integrated device run. The changelog is generated by `pnpm release`. | Docs match behaviour; limits listed.                                                                                                         |

Phases 2 and 3 do not wait for native work; phases 6 and 7 are independent of each other.
Update TODO.md items with verified work only, in the Delivered / Verified / Not run format.

### Spikes

- **S1, wiring:** can the autolinked library register an `AsmClassVisitorFactory` for the app's
  debug variant with no app edits? Prove on RN 0.70 (AGP 7.2.1, Gradle 7.5.1) and Expo 58
  (Gradle 9.4.1), and that release and `debugOptimized` are untouched. Record RN 0.62 as L0 only.
- **S2, hooks:** inject into `OkHttpClient$Builder.build()` and show that Expo's Glide client and
  Fresco's client now report. Check OkHttp 3.12 (RN 0.62 to 0.70), 4.9.2 and 5.x signatures and
  Fresco listener APIs in 2.0.0, 2.5.0 and 3.7.0. Check `GlideBuilder.addGlobalRequestListener`.
  Measure the build-time cost of the transform.
- **S3, tap overhead:** measure the body tap and sniff on the OPPO phone (and emulator) against
  an untapped run in an image feed: no visible scroll regression, at most 64 KiB extra heap per
  in-flight image, no change in image load completion. If it regresses, lower the cap or tap
  only responses whose declared length is at most a set size.

## 11. Verification

- Run for every phase: `pnpm vitest run`, `pnpm typecheck`, `pnpm lint`, `pnpm format:check`,
  `pnpm build`; Java phases add Gradle unit tests and debug and release assembly on the fixtures.
- Device use: the owner has connected an OPPO phone and allowed device tests for this work
  (spikes S1 to S3, phases 5 to 7: install, watch logcat, confirm rows arrive). Desktop smokes
  and the other e2e harnesses still do not run unless the owner asks; the owner checks the UI by
  hand. Each phase ends with a short manual checklist in its TODO item.
- Manual checklist outline: RN 0.70 `<Image>` shows an image row with facts; Expo `expo-image`
  shows one through the Glide path; a JS `fetch` of an image appears under Fetch/XHR and Image;
  filter counts; both themes and 200% zoom; a release build has no BKB output.
- Honest coverage: only combinations that ran are recorded as verified in
  `compatibility/network-inspector-verification.json`. Everything else is "unverified".

## 12. iOS later (not planned in detail)

Reuse as is: `ImageDetails`, `isImageRow`, the filter and the detail facts. New native work:
`NSURLSession` capture (a `URLProtocol` or delegate swizzling in debug builds only), adapters for
`RCTImageLoader`, SDWebImage, Kingfisher, Nuke and FastImage, `ImageIO` for header facts, and a
`transport` value for iOS. The same layered model (L0 without setup, L1 with build-time help, L2
adapters) and the same release no-op proof apply.

## 13. Risks

| Risk                                                       | Mitigation                                                                                                  |
| ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| The transform breaks an app's debug build or slows it      | Class-name filter, `try/catch` helpers, spike S2 build-time measurement, off switch `nativeNetwork: false`. |
| Body tap alters streaming behaviour                        | Skip rules, fallback to the untouched response, JVM tests with slow and aborted bodies.                     |
| Two interceptors on one client (L0 wrapper plus injection) | Idempotent injection and a marker check; covered by a test.                                                 |
| The URL and time join links an adapter load to a wrong row | Documented limit; exact URL equality, earliest unclaimed match, unmatched events dropped and counted.       |
| Image feeds flood the bridge                               | Batching, bounded queue, visible drop counter.                                                              |
| Library API drift (Glide 5, Coil 3, OkHttp 5)              | Proxy and name-based access, per-adapter degraded state, versions recorded in coverage.                     |

## 14. Owner decisions (2026-12-06)

| Id  | Decision                                                                                                                                                                       |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| O1  | The removal of `@bkbdev/core/images*` ships as a major version (2.0.0).                                                                                                        |
| O2  | Coil and Picasso are verified by adding `debugImplementation` dependencies and a small debug-only load trigger to the existing RN 0.70 fixture (no new fixture project).       |
| O3  | No rows for cache hits: they make no HTTP request. Adapter events only enrich existing rows (D8).                                                                              |
| O4  | The shared header cap goes from 16 to 32 names for JS and native.                                                                                                              |
| O5  | The OPPO phone connected by the owner may be used for the spikes and the native phases.                                                                                        |
| O6  | BKB does not show image previews or thumbnails: the developer can fetch the URL with curl, and image display in the desktop could hurt its performance. Removed from the plan. |

## 15. Where the build differs from this plan

Recorded by the integrated run on a phone (BKB-232, compatibility/network-images-verification.json).

- Fresco on the RN 0.70 fixture resolves to 2.6.0, not 2.5.0 (section 2). The adapter's floor
  stays 2.5.
- The hook is the `OkHttpClient(OkHttpClient.Builder)` constructor (D4, spike S2), and the plugin
  is delivered as in section 7.
- Expo also needs `android.gradlePath: "android"` in `expo-module.config.json`. Without it
  Expo's autolinking dropped the library's React Native package and no native event reached
  JavaScript (found in phase 8, fixed there).
- `image-load` items carry the library version (detected versions are registered when the
  module initializes), which the plan assumed but no code did until phase 8.
- An error response (4xx, 5xx) that a library closes unread ends as `response` with its status,
  not `abort`; an image row can also be recognised by an adapter's report when the response has
  no content type.
- Native events are only forwarded once JavaScript listens, so requests before that are lost.
