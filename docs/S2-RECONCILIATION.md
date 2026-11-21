# S2 backlog reconciliation

Reconciled on 2026-11-21 using existing execution records and the current source.
The BKB-014/016 reconciliation adds no runtime implementation or native test run.
A subsequent explicitly authorized physical-phone check now supplies BKB-017 evidence;
see [the phone result](PHYSICAL-ANDROID-NATIVE.md). Original verification
dates, checksums, failed attempts and platform limits remain unchanged.

The owner has explicitly instructed that S11, including BKB-053, must not start
until a new instruction. Updating these backlog records does not start that stage.

## Decisions

| Ticket  | Reconciled status                                         | Basis                                                                                                                                                                                          |
| ------- | --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| BKB-014 | Complete within the implemented inspector scope           | BKB-037 supplies the RN renderer adapters; BKB-038/039 provide source navigation and native acceptance on the approved Paper/Fabric/legacy combinations.                                       |
| BKB-016 | Complete for the recorded RN 0.70/iOS 18.5 Simulator path | BKB-036 proves capture and lifecycle; BKB-038 proves scaling/zoom, both landscape directions and configured source gestures; BKB-039 adds hierarchy/root/source cases.                         |
| BKB-017 | Complete within recorded native log/binding coverage      | BKB-022/032 already prove Android emulator and RN 0.70 Simulator binding/log coverage. The later OPPO CPH2239/Android 11 phone check passes with RN 0.70.15; physical iOS remains unsupported. |

## BKB-014: renderer and source feasibility

The active criterion is compatible React inspection through the installed RN
renderer, with Paper/Fabric selection and development source metadata. The chosen
implementation reads the existing development hook and uses its renderer APIs:

- Paper/Fabric adapters use `getInspectorDataForViewAtPoint` where available.
- RN 0.62 uses `UIManager.findSubviewIn` with `getInspectorDataForViewTag`.
- Unsupported or ambiguous renderer configurations fail instead of inventing owners.
- The desktop displays the reported hierarchy, bounded native view props and
  available JSX source through the authenticated SDK integration.

The original S2 note about matching a complete React DevTools frontend/backend
predates this implemented path. A separate React DevTools frontend is not an active
requirement in the current element-inspector plan and is not claimed delivered.
This reconciliation records the selected implementation; it does not add another
debugger connection or enable profiling.

The BKB-039 native records cover Expo 58/RN 0.88.1 Fabric on Android, RN 0.70.15
Paper on iOS 18.5 Simulator, and RN 0.62.3/JSC Paper on Android. Their result files
exist and report successful execution, SDK challenge verification and restored
configuration. Source and hierarchy scenarios include nested/wrapped views, a
scrolled list, explicit modal roots, shared workspace sources and source-editor
ownership. Source navigation executes a recorder CLI, not an installed editor GUI.

This closes the feasibility ticket without claiming full composite-component props,
component function definitions, every private renderer revision or every RN minor.
RN 0.62 owner ancestry may stop at memo/forwardRef boundaries. CDP remote inspection
on RN 0.62 remains unverified; the SDK inspector path has its own native evidence.

Sources: [element inspector](ELEMENT-INSPECTOR.md),
[inspector acceptance](INSPECTOR-ACCEPTANCE.md),
[BKB-037 verification](../compatibility/element-inspector-verification.json),
[BKB-039 verification](../compatibility/inspector-acceptance-verification.json).
The relevant source is `packages/sdk/src/inspector-renderer.ts`.

## BKB-016: Simulator capture, prerequisites and coordinates

The verified combination is the existing RN 0.70.15 Hermes/Paper build on iOS 18.5
Simulator with Xcode 16.4. BKB-036 records a real 1206 × 2622 capture, verified
process ownership, preview lifecycle and restored fixture configuration.

The selected capture route is `xcrun simctl io <udid> screenshot --type=png -`.
It uses Simulator tooling rather than ScreenCaptureKit. The permission/prerequisite
criterion is therefore reconciled against this route: Xcode/Simulator access, a
booted device and a current verified app/process binding. BKB does not request a
Screen Recording escalation or use a privileged fallback. The implementation reports
capture/tooling failures explicitly and validates PNG content and dimensions.
Existing unit checks reject non-PNG diagnostic output, including permission-denied
text; this is not a claim of a new native permission-denial experiment or a complete
macOS security-policy matrix.

The final BKB-038 Simulator result supersedes earlier orientation limitations. It
records native-accessibility-derived points, hierarchy/props selection, default
middle click, a keyboard alternative, remapped Alt-click and project/global editor
arguments. Both `landscape_left` and `landscape_right` open the expected source;
stale portrait/opposite-landscape frames are rejected and orientation is restored.
Desktop zoom/reflow checks are recorded separately in that verification manifest.
Automatic inspect orientation requires the optional debug-only BKBInspector pod;
periodic Preview retains the raw framebuffer capture.

This completion does not verify physical iOS, Expo iOS binaries, every iOS/RN
combination, arbitrary window layouts or every capture restriction. Those limits
remain explicit and are not silently added to BKB-016's completed scope.

Sources: [Preview platform paths](PREVIEW.md),
[BKB-036 verification](../compatibility/preview-verification.json),
[BKB-038 verification](../compatibility/inspector-editor-verification.json),
[BKB-039 verification](../compatibility/inspector-acceptance-verification.json).
The final BKB-038 iOS result is
`.bkb-local/evidence/preview/ios/1795178895632/result.json`.
The capture implementation is `apps/desktop/src/main/preview-capture.ts`.

## BKB-017: physical Android follow-up

Already covered, without needing a duplicate feasibility run:

- Android Logcat and SDK nonce/process binding in the three approved emulator fixtures.
- RN 0.70/iOS 18.5 Simulator Unified Logging, executable/UID/process-birth identity,
  reload/restart/rebind and Simulator shutdown invalidation.
- Bounded routing and capture coverage with explicit platform labels and limits.

At reconciliation, the remaining acceptance required an explicitly selected,
authorized physical Android device. The owner subsequently connected and authorized
an OPPO CPH2239/Android 11 phone; the RN 0.70 fixture now passes the checks below.
See [physical native evidence](PHYSICAL-ANDROID-NATIVE.md). Use an existing approved fixture with a compatible development
binary; no additional RN fixture project is needed. Record the phone model, Android
API/ABI, fixture/app identity and exact SDK/binary versions. Verify:

1. The SDK challenge binds the selected phone and actual app/PID/UID/process-start
   identity. Names alone cannot establish ownership.
2. Native Logs receives the fixture marker from that process; challenge markers are
   excluded and ReactNativeJS relay entries remain accurately labelled.
3. JS reload, native restart and device loss invalidate the old binding/capture;
   rebind targets the replacement process and stale identities are rejected.
4. Stop/unbind releases owned capture work, results retain their original workspace/
   runtime/device scope, and any temporary configuration or reverse mappings are restored.

The original document-only reconciliation did not test a phone. The subsequent
BKB-017 run temporarily installed the existing fixture, verified binding/log lifecycle
and ADB host USB detach/attach recovery, then restored the original installation and
configuration state. This does not start S11.
Physical Android preview/element inspection and LAN pairing also retain their own
unverified status; passing this binding/log ticket alone would not prove those tools.
Physical iOS remains unsupported, not a missing execution step in this ticket.
Simulator Unified Logging does not imply stdout/stderr or recovery of private values.

Sources: [native logging coverage](CONSOLE-NATIVE.md),
[Simulator binding](SIMULATOR-BINDING.md),
[Android collector verification](../compatibility/native-logs-verification.json),
[Simulator verification](../compatibility/simulator-binding-verification.json).

## Backlog after reconciliation

After the physical-phone follow-up there are 88 active ticket IDs: 80 checked and
eight unchecked. No S2 ticket remains unchecked. BKB-053 through BKB-060 in S11 are all unchecked
and not started under the owner's hold. Deferred profiling IDs remain deferred;
Expo Go remains excluded. The machine-readable summary is
[s2-reconciliation.json](../compatibility/s2-reconciliation.json).
