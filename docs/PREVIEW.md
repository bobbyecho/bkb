# Device preview

> Live preview (BKB-105/106, [decision 0004](decisions/0004-ux-redesign.md)): the dock
> mirrors Android Emulators over their local gRPC endpoint (scaled RGBA, up to the display's 60 fps, pushed to the renderer as they arrive),
> physical Android over the bundled scrcpy server v5.0.1 (H.264 decoded with WebCodecs),
> and Apple Simulators view-only through sequential `simctl` JPEG screenshots (about
> 8 fps; no input). Touches and keys reach only the selected Android device, in order: the one
> bound to the selected runtime or, while no app is bound, the selected connected device, with
> ownership re-validated at most once per second. When the selected device is not connected (not found, offline, not authorized, or its screen was lost) the panel shows a phone that says so instead of a screen, and the stream starts again by itself when the device returns.
> `BKB_LIVE_PREVIEW=0` forces the
> periodic capture described below. Preferences > Device can show the mirror's frames per
> second and an estimate of the delay from an input to the next frame over the picture. Measurements: [DEVICE-STREAM-SPIKE.md](DEVICE-STREAM-SPIKE.md).

BKB Preview displays periodic PNG screen captures inside the desktop application.
It uses the selected project, app/runtime and device from the shared toolbar. It
supports Android ADB devices (emulators and physical devices) and Apple Simulators
on macOS. Physical Android execution remains unverified until a real phone is tested;
physical iOS and Expo Go are unsupported.

## Start and stop

1. Connect an app-specific development build with the BKB SDK enabled.
2. Open Preview and choose **Refresh devices** if the device is missing. Authorize
   USB debugging on Android, or boot the Apple Simulator.
3. Select one device and app/runtime, then choose **Verify device binding**. The
   existing SDK native-log challenge establishes the actual device and process.
4. Choose **Start preview**. **Pause preview** retains the last image with a paused
   label; **Resume preview** begins a new session. **Stop preview** removes the image.

Captures run sequentially with a one-second wait after each completed frame.
Capture and process verification time reduce the effective update rate. This is
screen sampling, not a video stream or a guarantee of one frame per second. No
clicks, gestures or keyboard input are forwarded. Optional [element inspection](ELEMENT-INSPECTOR.md) is implemented in its own capture
mode, with configurable source gestures and an Open in editor action. Broader native
orientation and layout acceptance remain tracked in TODO.md and the compatibility records.

The image is the full device display, including system UI and other foreground
apps. Verifying the development app's process does not crop or filter the screen
or prove that app is currently foreground. Keep the intended app visible. Protected
content may be blank; BKB does not bypass screen capture restrictions.

## Platform paths and permissions

Android uses `adb -s <serial> exec-out screencap -p` for both emulator and physical
serials. USB debugging must be enabled and the host authorized. No root, MediaProjection
prompt or app screenshot module is used. Screenshot access still depends on device
policy and protected surfaces. USB SDK connections can use `adb reverse`; BKB does
not silently change device settings or establish a wireless ADB connection.

Simulator uses `xcrun simctl io <udid> screenshot --type=png -`. It reads the selected
Simulator framebuffer directly through Simulator tooling. This path does not use
ScreenCaptureKit or require macOS Screen Recording consent. Xcode tooling, Simulator access and a
booted device are required. Tool errors stay visible instead of triggering a more
privileged capture path. This does not provide physical-iOS mirroring.

Both transports pass explicit identifiers as argument arrays without a shell. PNG
width and height come from each frame, so the image retains its aspect ratio and
fits the panel when dimensions change. No portrait dimensions, density, system-bar
insets or pointer-to-native coordinate mapping are assumed by this display-only view.

## Ownership and resource limits

One desktop preview session and one capture/validation job may be active. A new
session cancels the previous owner; an old Stop cannot stop its replacement. Requests
cannot overlap or build a frame queue. Frames have session IDs, sequence numbers,
capture timestamps and pixel dimensions. Runtime generation, binding ID, device,
project root/token and native process identity are checked before and after capture;
a changed process, disconnected runtime/device or replaced registration discards the
result and requires starting again. Process proof uses the existing platform validators.

Changing project/runtime/device, leaving Preview, Stop, renderer navigation/crash,
window hide/minimize or window closure releases the session and aborts owned work.
A hidden document pauses capture; resuming is explicit. An abandoned session expires
after 15 seconds. Capture commands have an eight-second timeout, a shared 12-second abort signal for capture/validation commands, and cancellation.
Agent IPC retains its own request timeout. Only direct capture/validation command
processes are owned; the ADB server, unrelated Metro servers and device are not stopped.

PNG output is capped at 16 MiB, dimensions at 8192 per side and total pixels at
32 million. Signature/header/end markers are checked before IPC; image decoding
failures stop the renderer session with a visible error. Screenshots are held only
in memory by the product. There is no frame history, export or disk recording.

## Verification

`tests/preview.test.ts` checks device command identity, invalid PNG/dimension limits,
cross-workspace and unauthorized selection, runtime/registration replacement,
non-overlap, cancellation, replacement-safe Stop and abandoned-session expiry.

After `pnpm build`, run the desktop/native checks against the existing fixtures:

```sh
BKB_ANDROID_SERIAL=emulator-5554 pnpm test:preview-desktop
BKB_IOS_UDID=<booted-simulator-udid> pnpm test:preview-desktop ios
```

The Android route uses the pinned Expo development fixture; the iOS route uses the
installed RN 0.70 Simulator build and an owned Metro on port 18088. The iOS launch
argument sets the bundle host only for that process; existing Metro on 8088 is not
stopped. The probe restores fixture pairing inputs and prior ADB reverse mappings,
stops its own app/Metro/Electron, and writes evidence under `.bkb-local/evidence/preview`.
Test screenshots are separate from the application's in-memory-only capture behavior.
