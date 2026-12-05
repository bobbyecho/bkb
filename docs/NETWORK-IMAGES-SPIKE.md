# Network image capture: spike findings (BKB-224) and tap measurement (BKB-228)

Status: written on 2026-12-06 while doing phase 0 and phase 4 of
[NETWORK-IMAGES-PLAN.md](NETWORK-IMAGES-PLAN.md). Everything below states how it was checked.
"Device" means the OPPO CPH2239 (Android 11, arm64) the owner connected for this work, unless
the emulator (API 36) is named. Throwaway prototype code is in `scripts/spikes/network-images/`
and is wired into nothing that is published.

## 1. Decisions

| Question                                                        | Answer                                                                                                                                                                                         |
| --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Can the autolinked library wire the transform with no app edit? | No on React Native CLI projects (the app is configured before the library is). Yes on Expo SDK 58 through `expo-module.config.json`.                                                           |
| Go or no-go for L1                                              | Go, with one app edit on React Native CLI projects (a single `apply from:` line) and no edit on Expo.                                                                                          |
| Minimum AGP for L1                                              | 7.2 (the `variant.instrumentation` API). Verified on 7.2.1 and 9.2.1. RN 0.62 (AGP 3.5.2) stays at L0.                                                                                         |
| Delivery layout for phase 5                                     | One Gradle plugin source directory in the package (`android/bkb-network-gradle-plugin`), used as is by Expo and compiled to a jar shipped next to an `apply from` script for React Native CLI. |
| Where the transform inserts for OkHttp                          | The constructor `OkHttpClient(OkHttpClient.Builder)`, not `Builder.build()`: `new OkHttpClient()` (Coil 2's default client) never calls `build()`. Plan decision D4 changes accordingly.       |
| Does `expo-image` need L1?                                      | No. Its Glide module uses React Native's shared OkHttp client, so L0 already reports its loads (verified on Expo 58).                                                                          |
| Picasso                                                         | OkHttp level only. Picasso 2.x has no documented hook that gives the load source.                                                                                                              |
| Body tap cost (S3)                                              | See section 5.                                                                                                                                                                                 |

## 2. S1: wiring

### 2.1 Why the library cannot do it alone

`scripts/spikes/network-images/spike-install.sh` copies the library into a fixture and adds a
line to its `build.gradle` that prints the evaluation order. On RN 0.70 (Gradle 7.5.1, AGP 7.2.1):

```
BKBSPIKE library evaluated; :app executed=true projects=[:app, :bkbdev_core, :react-native-async-storage_async-storage]
```

The app project is evaluated, variants included, before the autolinked library's `build.gradle`
runs. Registering the transform from there fails:

```
It is too late to add actions as the callbacks already executed.
```

The same order holds for any autolinked library, so a library-only wiring is out. Expo's
autolinking differs (section 2.4).

### 2.2 What works on React Native CLI projects

One line at the end of `android/app/build.gradle`:

```groovy
apply from: "../../node_modules/@bkbdev/core/android/bkb-instrument.gradle"
```

The script (`scripts/spikes/network-images/bkb-instrument.gradle`) registers the transform for the
build type named `debug` only (`onVariants(selector().withBuildType('debug'))`), so `release` and
`debugOptimized` are never touched. Three things had to be solved, each found by a failed build:

1. `buildscript { classpath files(jar) }` inside an applied script gives the jar a class loader
   whose parent is the build-level scope, not the project's, so the transform class cannot see
   AGP (`NoClassDefFoundError: com/android/build/api/instrumentation/AsmClassVisitorFactory`).
2. A plain `URLClassLoader` built in the script makes AGP fail with `Cannot hash implementation of
class ...$Inject loaded by an unknown classloader`.
3. Adding the jar to the app project's own class loader works: `project.buildscript.classLoader
.addURL(jar.toURI().toURL())`. This relies on a method of Gradle's loader class; the script must
   catch a failure and warn instead of breaking the build.

Gradle also caches the transformed dependency jars keyed on the transform's parameters, not on the
jar that holds the transform. After a jar change the old transformed OkHttp stayed in use until the
registration passed a changing `version` parameter (`@Input Property<String>`). Phase 5 passes the
package version.

### 2.3 Evidence

- RN 0.70.15, Gradle 7.5.1, AGP 7.2.1, JDK 11, debug: `apkanalyzer dex code` shows
  `invoke-static {p1}, Ldev/bkb/network/BKBHooks;->beforeBuild(Ljava/lang/Object;)V` as the first
  instruction of `okhttp3.OkHttpClient.<init>(OkHttpClient$Builder)` and, with the same call on
  `p0`, of Fresco's `ImagePipelineConfig$Builder.build()`, `coil.ImageLoader$Builder.build()` and
  `Picasso$Builder.build()`. The device run logged `hook reached ...` for each at app start. (The
  first prototype hooked `OkHttpClient$Builder.build()`; section 4 says why that moved.)
- Expo 58.0.26 (RN 0.88.1, Gradle 9.4.1, AGP 9.2.1 from the React Native Gradle plugin's version
  catalog, JDK 17), debug: the same call is in the `OkHttpClient` constructor,
  `ImagePipelineConfig$Builder.build()` and `GlideBuilder.build(Context, List, AppGlideModule)`, both
  with the `apply from` line and with the zero-touch plugin of section 2.4.
- Release and `debugOptimized` stay untouched. RN 0.70 `assembleRelease` with the line applied:
  the only `dev.bkb.network` classes in the dex are `BKBNetworkPackage`, `BKBNetworkCapture` and
  `R`/`BuildConfig`; the string `BKBHooks` occurs in no dex file; the `OkHttpClient` constructor has
  no BKB reference; with the Coil and Picasso dependencies of section 4 in the project the release
  dex holds no Coil or Picasso class. Expo `assembleDebugOptimized`: the same stub classes, no
  `BKBHooks` string and an untouched constructor. Expo `assembleRelease` (R8 on) contains no
  `dev.bkb` class at all and no `BKBHooks` string. Both Expo builds were made with the final constructor transform, applied by the zero-touch plugin (R8 renames the constructor in the release build, so only the class and string checks apply there).
- Not run: `pnpm test:release-noop` (it also needs the real fixtures' JS entry; its assertions get
  extended in phase 5).

### 2.4 Expo: no app edit

Expo's autolinking reads `expo-module.config.json` from every package. `android.gradlePlugins`
makes it add the plugin's source directory as an included build, put it on the root project's
classpath and apply it to `:app` (this is how `expo-dev-launcher` ships its own OkHttp transform).
On Expo 58 this was verified with the transform packaged as a Gradle plugin
(`scripts/spikes/network-images/expo-plugin`, copied under the package's `android/`) and this file
at the package root:

```json
{
  "platforms": ["android"],
  "android": {
    "name": "bkbdev_core",
    "gradlePlugins": [
      {
        "id": "bkb-network-gradle-plugin",
        "group": "dev.bkb",
        "sourceDir": "android/bkb-network-gradle-plugin"
      }
    ]
  }
}
```

`android.name` matters. Without it Expo includes the package's `android/` folder as project
`:bkbdev-core` while React Native's autolinking includes the same folder as `:bkbdev_core`, and the
build fails on duplicate resources. With the name set to React Native's, both include the same project.
The debug build had the hook in the dex with no line in `app/build.gradle`. Which Expo SDK first
read `gradlePlugins` was not checked; only SDK 58 is verified.

Two transforms on the same method (Expo's dev client adds its own interceptors to
`OkHttpClient$Builder.build()` when `EX_DEV_CLIENT_NETWORK_INSPECTOR` is on) work together. AGP
puts the transform registered last first in the chain. Expo's visitor emits the whole method body in
`visitCode` and never forwards it, so BKB's visitor emits its call before it forwards `visitCode`
(and, if it is downstream, before the first instruction it receives).

### 2.5 AGP versions

`javap` on `gradle-api` jars: `AsmClassVisitorFactory` exists from 4.2; `androidComponents` and
`Component.transformClassesWith` from 7.0; `Variant.getInstrumentation()` from 7.2.0. Built and run:
7.2.1 and 9.2.1. Not built: 7.0, 7.1 and 8.x. L1 requires 7.2. Below that (RN 0.62 uses 3.5.2) the
script prints a warning and the app stays at L0.

## 3. S2: hooks

### 3.1 Signatures (`scripts/spikes/network-images/api-probe.sh`)

| Library                                             | Result                                                                                                                                                                                                                                                                                                                                                                                                              |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| OkHttp 3.12.12, 4.9.2, 4.12.0, 5.5.1 (`okhttp-jvm`) | `Interceptor.intercept(Chain)`, `Chain.call()`, `Response.code()`, `cacheResponse()`, `networkResponse()`, `priorResponse()`, `protocol()`, `Request.tag()`, `url()`, `ResponseBody.source()`, `contentType()`, `contentLength()` and `OkHttpClient$Builder.build()` have the same Java signature in all four.                                                                                                      |
| Fresco 2.0.0, 2.5.0, 3.7.0                          | `ImagePipelineConfig$Builder.build()` and `setRequestListeners(Set<RequestListener>)` in all three. `RequestListener2` and `setRequestListener2s` from 2.5.0. `drawee.backends.pipeline.info.ImageOriginListener` and `ImageOriginRequestListener` in all three. `setRequestListeners` replaces the set, so a hook must read the existing listeners first (private field in 2.x, `getRequestListeners()` in 3.7.0). |
| Glide 4.8.0, 4.9.0, 5.0.5                           | `GlideBuilder.addGlobalRequestListener(RequestListener<Object>)` exists since 4.9.0 and in 5.0.5, not in 4.8.0. `GlideBuilder.build` is `build(Context)` in 4.8 and 4.9 and `build(Context, List<GlideModule>, AppGlideModule)` in 5.0.5, so a hook matches on the name `build`.                                                                                                                                    |
| Coil 2.7.0                                          | `ImageLoader$Builder.build()` and `eventListener(EventListener)`; `EventListener` is an interface, so a `java.lang.reflect.Proxy` can implement it.                                                                                                                                                                                                                                                                 |
| Coil 3.6.3                                          | `ImageLoader$Builder.build()` and `eventListener(EventListener)`, but `EventListener` is an abstract class: a `Proxy` cannot implement it. Use `coil3.intercept.Interceptor` (an interface whose `intercept` is a `suspend` function) through `components`, or per-request `ImageRequest$Listener`.                                                                                                                 |
| Picasso 2.8, 2.71828                                | `Picasso$Builder.build()`, `listener(Picasso$Listener)`. The listener only gets failures (`onImageLoadFailed(Picasso, Uri, Exception)`); `LoadedFrom` is reachable only per request. No clean documented hook for the load source: **OkHttp level only**.                                                                                                                                                           |
| Picasso 3.0.0-alpha06                               | `addEventListener(EventListener)` reports cache hits, cache misses and bitmap decodes without URLs. Not useful for rows.                                                                                                                                                                                                                                                                                            |

### 3.2 Which clients report

Method: build the fixture, install it on the device, serve four differently typed images from
`scripts/spikes/network-images/image-server.mjs` through `adb reverse`, load them with RN's
`<Image>` (Fresco) and, on Expo, with `expo-image` (Glide) and read the `BKB` log lines.

- RN 0.70 and Expo, L0 only (no transform): RN `<Image>` loads are reported. On Expo, `expo-image`
  loads (a WebP and a GIF) are reported too, one start and one end each. The reason is in
  `expo-image`'s `ExpoImageOkHttpClientGlideModule`: it takes `OkHttpClientProvider`'s shared
  client. `react-native-fast-image` was not installed and is not covered by this finding.
- With the transform and the L0 factory wrapper together, every request was reported **twice**
  (two start events within 3 ms on one thread). The wrapper added its interceptor to a client the
  hook had already given one. Phase 4 makes the addition idempotent (`BKBNetworkInterceptor.addTo`);
  with it every URL is reported once on both fixtures, device-verified.
- Glide's own client: no app using one was installed; the hook reached `GlideBuilder.build` on Expo.
  Coil and Picasso are in section 4.

### 3.3 Build time (clean `assembleDebug`, one ABI, no daemon, three runs each)

| Fixture                           | Without the transform | With it, transformed jars not cached | With it, cached |
| --------------------------------- | --------------------- | ------------------------------------ | --------------- |
| RN 0.70 (Gradle 7.5.1, AGP 7.2.1) | 12, 11, 11 s          | 10, 10, 10 s                         | 10, 9, 10 s     |
| Expo 58 (Gradle 9.4.1, AGP 9.2.1) | 19, 20, 17 s          | 20, 22, 21 s                         | 19, 17, 16 s    |

`scripts/spikes/network-images/measure-build.sh` forces the uncached case by touching the jar, which
changes the parameter. The cost is within noise on RN 0.70 and about 2 seconds (10 percent) on the
larger Expo build the first time; later builds reuse the cached transform.

## 4. Coil and Picasso triggers (owner decision O2)

Added to `fixtures/rn-070/android/app/build.gradle`:
`debugImplementation("io.coil-kt:coil:2.0.0")` and `debugImplementation("com.squareup.picasso:picasso:2.8")`,
plus `src/debug/java/com/bkbhermes/BkbImageLibraryTriggers.java` (a `ContentProvider`, the way to
run code at process start from `src/debug` without touching the app's main sources, registered in
`src/debug/AndroidManifest.xml`). Eight seconds after start it loads one image through each
library from the spike image server. It reaches a phone and an emulator alike through
`adb reverse tcp:8099 tcp:8099` and `127.0.0.1` (debug builds allow cleartext). Nothing here is in a
release build: no Coil or Picasso class is in the release dex.

Versions: Coil 2.0.0 (May 2022) and Picasso 2.8 were the first tried and both compile with the
fixture's compileSdk 31, AGP 7.2.1, Gradle 7.5.1 and JDK 11. Newer Coil 2 releases were not tried;
they raise the AndroidX versions they need, and Coil 3 needs a newer Kotlin and compileSdk than
this fixture has. Picasso 2.8 is the last 2.x with a plain `Builder`.

Side effect: Coil 2 depends on OkHttp 4, so Gradle resolves OkHttp **4.9.3** (okio 3.0.0,
kotlin-stdlib 1.6.10) in this fixture's debug builds instead of React Native's 3.12.12. Release
builds keep 3.12.12. The 3.12.12 path is covered by the JVM tests (`-PokhttpVersion` default) and
by the device runs of section 5, which were made before these dependencies were added.

Result on the device (RN 0.70, transform active, one load per library):

| Library     | Reported | Facts                                                   |
| ----------- | -------- | ------------------------------------------------------- |
| Fresco (RN) | yes      | start and end, `boundary: load`, bytes, JPEG 1200 x 900 |
| Picasso 2.8 | yes      | start and end, WebP 1200 x 900, bytes                   |
| Coil 2.0.0  | yes      | start and end, JPEG 1200 x 900, bytes                   |

Coil was **not** reported by the first prototype, which hooked `OkHttpClient$Builder.build()`. The
dex of Coil's default client factory (`ImageLoader$Builder$build$3`) is `new OkHttpClient()`, whose
no-argument constructor calls `this(Builder())` and never `build()`. The server did receive the
request, so the miss was in capture, not in loading. Moving the insertion to the constructor
`OkHttpClient(OkHttpClient.Builder)` fixed it, and still covers `Builder.build()`. Without the transform
(L0 only, checked on the same device) the Fresco loads are reported and the Coil and Picasso loads
are not, as expected: their clients are not React Native's. Not run: the hooks for library events
(phases 6 and 7).

## 5. S3: body tap overhead

Setup: RN 0.70 fixture, debug APK with the final phase 4 library (before the Coil and Picasso
dependencies, so OkHttp is 3.12.12), OPPO CPH2239, Android 11, Metro and the image server on the
Mac through `adb reverse`. `s3-run.sh` starts the app, scrolls a two-column list of 150 distinct
image URLs (JPEG, WebP, PNG and GIF, 18 to 217 KB) at 4,000 px/s, waits six seconds after the end and
prints what the app reported, the app process's CPU ticks (utime plus stime over the run) and its
Java heap. The tap is switched off with a patched flag in the fixture's copy only; events are still
published in both modes, so only the tap differs. Four runs per mode:

| Mode    | Images loaded per run | Feed time (ms)          | CPU ticks (10 ms)             | Java heap after (KB)       |
| ------- | --------------------- | ----------------------- | ----------------------------- | -------------------------- |
| Tap on  | 99, 100, 102, 98      | 9945, 9903, 9962, 9973  | 2425, 2509, 2573, 2408 (2479) | 16568, 15088, 16780, 17316 |
| Tap off | 100, 100, 98, 96      | 10011, 9886, 9881, 9742 | 2453, 2438, 2485, 2542 (2480) | 18072, 15104, 17364, 15468 |

No difference beyond run-to-run noise: no failed load in any run, the same loads completed, mean CPU
2479 against 2480 ticks. The count of images loaded varies by a few between runs in both modes
because the list only renders what the scroll reaches. No scroll regression was looked for by eye;
the feed time is set by the scroll timer, so it does not measure frame rate.

Per-request cost, measured on the device with `BKBSpike.bench` (200 KiB body in memory, 3000
requests, after 500 warm-up requests, three launches):

| Quantity                                       | Without tap | With tap (64 KiB kept) | Difference   |
| ---------------------------------------------- | ----------- | ---------------------- | ------------ |
| Read one 200 KiB body (microseconds)           | 688 to 720  | 947 to 995             | +245 to +290 |
| Allocated per in-flight body read for 70 000 B | 158.4 KB    | 228.3 to 228.6 KB      | +69.9 KB     |

The allocated figure is the runtime's cumulative allocation counter
(`Debug.getRuntimeStat("art.gc.bytes-allocated")`), so garbage collector timing does not move it.
It is the 64 KiB head buffer (65,536 bytes) plus about 4 KB of wrapper objects and buffer segments.
A direct heap-used measurement was tried first and discarded: it varied by more than 100 KB per
body from run to run. The limit the plan states, "at most 64 KiB extra heap per in-flight image",
holds for the image bytes and is exceeded by about 4 KB of objects. The unit test
`theCapturedHeadNeverExceedsTheLimit` pins the 64 KiB bound. Earlier in the work the head was copied
a second time when the body settled; settling now hands out the buffer, which took the difference per
read from about 375 to about 260 microseconds.

Conclusion: the tap does not regress this scenario, so the 64 KiB cap and tapping every response
that is not skipped stay as planned. Not measured: the emulator, Fabric (Expo) and an app with a
heavier image feed than 10 images per second.

## 6. Not verified

- AGP 7.0, 7.1 and 8.x; Gradle 8.x; Expo SDKs before 58 and whether they read `gradlePlugins`.
- `react-native-fast-image` and any app-owned `OkHttpClient`: the transform inserts into every
  `OkHttpClient$Builder.build()`, but only the clients named above were loaded on a device.
- The `apply from` script on a Gradle that makes the project class loader's `addURL` unavailable.
- RN 0.62 build results are in section 7.

## 7. RN 0.62 (L0 only)

Fixture rn-062 (RN 0.62.3, AGP 3.5.2, Gradle 6.0.1, JDK 11, Node 14) with the `apply from` line added
to its `app/build.gradle` and the phase 4 library installed: `assembleDebug` succeeds and the script
prints `BKB: androidComponents is missing (AGP older than 7.0): no OkHttp instrumentation.` with
the build otherwise untouched; the debug dex holds the new library classes (compiled at AGP 3.5's
default Java level). `assembleRelease -x bundleReleaseJsAndAssets` succeeds and holds only the stub
classes. The JavaScript bundle step could not run in this worktree because Metro 0.58 does not follow
the symlinked `node_modules` the worktree uses; that is a worktree artifact, not a library finding.
Not run: the RN 0.62 app on a device.

## 8. What phase 5 takes from this

- Insert at `OkHttpClient(OkHttpClient.Builder)` and at the `build` of the Fresco, Glide, Coil and
  Picasso builders, with the visitor shape in `BkbInstrumentationFactory` (emit before forwarding
  `visitCode`, and lazily before the first instruction).
- Pass the package version as an `@Input` parameter of the transform.
- Ship the plugin source in `android/bkb-network-gradle-plugin` (Expo includes it as is, with
  `expo-module.config.json` and `android.name: "bkbdev_core"`), build a jar from the same source for
  `bkb-instrument.gradle`, and have the CLI add the one `apply from` line. The prototype jar is built
  by `scripts/spikes/network-images/transform` (`./gradlew jar`, wrapper included); phase 5 needs a
  documented script that builds it at pack time and a test that the jar matches the source.
- `BKBHooks` must call `BKBNetworkInterceptor.addTo`, so the L0 wrapper and the hook never both add.
- Coil 3's `EventListener` is an abstract class: a `Proxy` adapter cannot implement it.
- Fresco's `setRequestListeners` replaces the set: merge with the existing listeners.
