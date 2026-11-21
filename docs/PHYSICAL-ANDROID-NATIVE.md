# Physical Android native binding and logs

BKB-017 passes on one explicitly selected physical OPPO CPH2239 running Android 11
(API 30), using the existing RN 0.70.15 / React 18.1.0 / Hermes debug fixture.
The phone supports arm64-v8a, armeabi-v7a and armeabi; the existing arm64 APK was used
without rebuilding or adding a fixture project. No application/SDK implementation
change was needed. S11/BKB-053 remains on the owner's hold.

## Verified checks

- The SDK nonce establishes the selected phone/app process. The recorded PID matches
  `pidof com.bkbhermes`, and the binding UID matches the fixture's `run-as` UID.
  Boot identity and process-start identity remain part of the normal binding checks.
- The fixture marker arrives through PID-scoped Android Logcat with `source: native`.
  Its `ReactNativeJS` tag identifies native JS relay output; this is not relabelled
  as a Java/Kotlin-origin message or claimed as every possible native output channel.
  Binding-challenge markers are absent from retained diagnostic events.
- SDK Refresh creates a replacement JS runtime in the same native process, revokes
  the old capture and requires fresh verification. Commands for the retired runtime fail.
- Restarting only the fixture app replaces its process identity, invalidates the
  previous binding and permits rebind/capture in the replacement process.
- Device-scoped ADB host USB detach/attach interrupts the real log transport, revokes
  the old binding and permits rebind after the SDK/Metro reverse mappings are restored.
  This is a host transport-loss test, not a physical cable pull or a claim about every
  USB/power failure mode. The ADB server and emulator are not restarted.
- Retained events preserve their original workspace/runtime/device/process origins.
  Stop produces an idle session, and Unbind removes the session and target binding.

The original fixture input hashes, phone reverse mappings and installation state
are restored. The fixture was absent before this run, so the probe removed its
newly installed APK afterward. It stopped its owned app/Metro/agent, restored the
entry/pairing/debug-host setup and removed its temporary module. The pre-existing
Metro process on 8088 and emulator reverse mapping on 8081 were preserved. No phone
rotation, animation, wireless-debugging or other device settings were changed.

## Evidence and reproduction

The passing result is
`.bkb-local/evidence/native-phone/1795246439975/result.json`.
The public summary, exact APK/SDK/agent checksums and coverage limits are in
[physical-android-native-verification.json](../compatibility/physical-android-native-verification.json).
The raw selected-device identity remains in the local evidence rather than the
public summary. Earlier setup failures are not compatibility evidence.

With the existing fixture APK and built agent available, explicitly select an
ADB-authorized physical phone:

```sh
BKB_ANDROID_SERIAL=<phone-serial> pnpm test:native-phone
```

The probe uses the existing RN 0.70 fixture and an owned Metro on 18088. It temporarily
installs that debug APK if needed; it does not replace an incompatible installed
binary without the normal installer checks. An existing installation remains
installed. A newly installed fixture is removed after the probe. USB detach/attach
requires the host's ADB/libusb support; this command does not enable wireless ADB,
kill the shared ADB server or operate on all connected devices.

## Limits

This proves the native binding/log path on the recorded phone/OS/fixture only.
Physical Android Preview, element inspection, LAN pairing, simultaneous multi-phone
capture, other Android/RN combinations and long-session/load behavior remain
unverified by this check. Physical iOS remains unsupported. Existing emulator and
RN 0.70/iOS Simulator records retain their separate scope; no profiling or native
memory sampling was added.
