# Device stream spike (BKB-104)

Status: spike complete on 2026-11-21. Measurements only; no product code ships here.
Plan context: [UX-REDESIGN.md](UX-REDESIGN.md#technical-plan). Raw results are in
`.bkb-local/evidence/device-stream-spike/` (local only).

## Environment

- macOS development machine, Android Emulator 36.3.10.0, AVD `pixel_9_pro_android_16`
  (1280 x 2856), Android 16.
- RN 0.70 fixture (`com.bkbhermes`) in the foreground, using `startBkb` from BKB-103.
- Probe: [`scripts/probes/emulator-grpc-spike.mjs`](../scripts/probes/emulator-grpc-spike.mjs)
  with `@grpc/grpc-js` 1.14.7 and `@grpc/proto-loader` 0.8.1 (root dev dependencies).

## Emulator gRPC access

- The emulator writes `running/pid_<pid>.ini` under the AVD temporary directory
  (`~/Library/Caches/TemporaryItems/avd/running` on macOS) with `port.serial`,
  `grpc.port` and `grpc.token`. `emulator-<port.serial>` is the adb serial, so a BKB
  device ID maps to its gRPC endpoint without user input.
- `authorization: Bearer <grpc.token>` is accepted. The JWT allowlist was not needed.
- The service definition ships with the emulator: `emulator/lib/emulator_controller.proto`.
  BKB should vendor a pinned copy rather than read it from the user's SDK at runtime.
- Scaling works only when both `width` and `height` are set. With `width` alone the
  emulator returns full-resolution frames (11 MB RGB888).
- Default gRPC receive limit (4 MB) rejects full frames; the client must raise it or
  request scaled frames.

## Results

| Measurement (10-20 samples)                   | p50        | p90         | Size   |
| --------------------------------------------- | ---------- | ----------- | ------ |
| `adb exec-out screencap -p` (current Preview) | 614-738 ms | 873-1317 ms | PNG    |
| gRPC `getScreenshot` PNG, full size           | 258 ms     | 338-823 ms  | 128 KB |
| gRPC `getScreenshot` PNG, 540 x 1204          | 41-49 ms   | 106 ms      | 39 KB  |
| gRPC `getScreenshot` RGB888, 540 x 1204       | 20-23 ms   | 36 ms       | 1.9 MB |
| gRPC `sendTouch` round trip                   | 0.7-1.5 ms | 3.1 ms      |        |

| Stream with a tap every 500 ms (8 s) | Frames per second | Tap to changed frame p50 / p90 |
| ------------------------------------ | ----------------- | ------------------------------ |
| RGB888 1280 x 2856                   | 54                | 67 / 116 ms                    |
| RGB888 540 x 1204                    | 55                | 62 / 79 ms                     |
| RGB888 359 x 803                     | 56                | 54 / 84 ms                     |

"Tap to changed frame" is measured from `sendTouch` to the first streamed frame whose
"Events sent" text region changed, so it includes the app's own JS update and render.
Each of 16 taps produced exactly one detected change.

### Inspector hit test (current BKB path, RN 0.70)

| Step per selection                              | Average                  |
| ----------------------------------------------- | ------------------------ |
| Android content-root origin (UI Automator dump) | 2431 ms                  |
| SDK `measure`                                   | 28 ms                    |
| SDK `inspect` (renderer hit test)               | 21 ms                    |
| Second `measure` plus process check             | 81 ms                    |
| Source navigation bookkeeping                   | 1 ms                     |
| Whole `inspectPoint` p50 / p90                  | 1812-2122 / 2630-2690 ms |
| `prepareInspection` (capture plus geometry) p50 | 3535 ms                  |

The hit test itself is fast. The per-call UI Automator origin dominates, and with a
15-second frame lease only about five selections fit before the frame expires.

## Decisions for BKB-105

1. **Frames:** stream RGB888 scaled to the dock size times device pixel ratio, capped
   at 30 fps, and paint it on a canvas. Do not use PNG for live frames.
2. **Input:** forward pointer and keys with `sendTouch`, `sendMouse` and `sendKey` in
   device pixels mapped from the canvas. Round trips are about 1 ms.
3. **Hover:** call only SDK `inspect` against cached origin and geometry (about 50 ms),
   throttled to at most 20 per second with latest-wins cancellation. Refresh the origin
   once per session and after rotation or a geometry change reported by `measure`.
4. **Click select and open source:** keep today's full validation (fresh origin, process
   check, ownership), which costs about 2.5 seconds but runs once per explicit action.
5. **No frame lease in the live flow:** the live stream replaces captured frames, so
   the 15-second expiry no longer applies to hover; selection still verifies ownership.

## Not covered

- RN 0.62 and Expo 58 hit-test timings were not measured; only the RN 0.70 fixture was
  running with `startBkb`. BKB-105 acceptance must repeat the inspector measurement in
  all three fixtures.
- Physical Android (scrcpy server) and iOS Simulator backends are BKB-106.
- Measurements are from one machine and one emulator; they are not performance claims.

## Physical Android and iOS Simulator (BKB-106)

### Physical Android (scrcpy server v5.0.1)

Measured on OPPO CPH2239, Android 11, RN 0.70 fixture with `startBkb`:

- The bundled server starts in about 1.1 s (push, `adb forward`, `app_process`) and
  streams H.264 at `max_size` 900 (404 x 900), decoded in the renderer with WebCodecs.
- Three canvas taps produced the app's 12 events; hover inspection answered in
  15-28 ms after the first call (193 ms); click selection resolved `App.js:41:5`.
- With a forward tunnel the TCP connect succeeds before the server listens; the client
  must read the dummy byte before treating the socket as ready.

### iOS Simulator (iPhone 16 Pro, iOS 18.5)

| `simctl io screenshot` (8 samples) | p50    | max    | Size   |
| ---------------------------------- | ------ | ------ | ------ |
| PNG                                | 338 ms | 391 ms | 3.3 MB |
| JPEG                               | 163 ms | 335 ms | 290 KB |

A sequential JPEG loop delivered about 8 frames per second (40 frames in 5 s at
1206 x 2622). BKB uses it as a view-only live mirror: Inspect (hover, select, source)
works through the SDK hit test; Interact is disabled.

Not delivered, needs an owner decision:

- **Simulator input.** `simctl` has no touch or key injection. The working approach
  (as in idb) is a signed helper that loads the private CoreSimulator/SimulatorKit HID
  client; private framework use can break with any Xcode release.
- **Higher frame rate.** ScreenCaptureKit window capture of Simulator.app would be
  smoother but requires the macOS Screen Recording permission prompt.

The iOS path was verified at the frame-loop level only; an end-to-end Simulator run
with an SDK runtime and binding is still pending.
