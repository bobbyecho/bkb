# Workspace and device routing verification

BKB-026 closes the automated S3 routing matrix. The new integration case uses real
loopback SDK WebSockets and the production pairing, native service, event store and
Refresh service, with a controlled native-device adapter. It does not launch two
physical devices or extend React Native/OS compatibility claims.

## Matrix and evidence

| Boundary                                  | Evidence                                                                                                                                                         |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Two worktrees with one logical project ID | Distinct roots/workspace tokens, matching app names and runtime nonces; incoming SDK frames cannot override their authenticated owner                            |
| Two devices with matching names/PIDs      | Two active native streams retain independent device/workspace/target origins despite both using PID 42                                                           |
| Runtime reconnect                         | Only the replaced socket closes; its connection generation changes and native binding must be verified again; the other device continues capturing               |
| PID reuse                                 | Changing the simulated process birth for the same PID invalidates only that device's binding and drops its queued lines                                          |
| Workspace removal                         | Removed SDK authorization closes on the next frame; its native stream stops and its history is purged; the other workspace continues receiving SDK/native events |
| Wrong-workspace commands                  | Native start and runtime Refresh reject another workspace's target without executing a callback                                                                  |
| Refresh isolation                         | An invalid cross-workspace attempt cannot consume the legitimate owner's cooldown slot                                                                           |
| Late process validation                   | Replacing the target/peer while process validation is pending prevents old binding activation                                                                    |
| Concurrent process claims                 | Two workspace nonce proofs for one OS process may complete together, but only one workspace can activate a binding                                               |

`tests/workspace-routing.test.ts` keeps the transport/device scenarios in one
integration case, using `tests/routing-harness.ts` for bounded socket/stream setup
and cleanup. `tests/native-races.test.ts` adds two deterministic validation races.
No RN fixture project, predefined custom-log adapter or extra test framework is added.

Existing cases remain part of the acceptance evidence:

- `metro-routing.test.ts`: same logical project and debugger page in separate
  worktrees, endpoint aliases, independent reconnect/context generations, late
  discovery and workspace removal.
- `pairing.test.ts` and `sdk-session.test.ts`: shared local/LAN socket ownership,
  replacement generations, restart reconnect and obsolete socket callbacks.
- `storage.test.ts` and Images routing/lifecycle tests: provider/runtime scope,
  request cancellation, disposal and late completion without cross-target delivery.
- Android process and Simulator binding tests: UID/executable, boot/process birth,
  ambiguous PID and device loss checks. Existing device-run evidence remains in
  [Native Logs](CONSOLE-NATIVE.md) and [Simulator binding](SIMULATOR-BINDING.md).

## Corrections made during verification

Native verification now checks the current record again after awaiting process
validation and requires the authoritative target object to remain registered.
Process ownership is checked again immediately before activation. An earlier check
alone cannot serialize concurrent proofs that are both still pending.

Refresh cooldown keys now include operation scope and workspace, alongside the
target/Metro identity. A rejected request referencing another workspace's target
therefore cannot throttle that target's legitimate owner.

## Reproduction and limits

Run the focused new cases with:

```sh
pnpm exec vitest run tests/native-races.test.ts tests/workspace-routing.test.ts
```

`pnpm check` also runs the existing routing/ownership tests, compiler/lint/native
function checks, build and probe/asset/collector contracts. All resources created
by the new cases are closed in cleanup; no ADB session, Simulator, Metro bundler or
external project is started.

The adapter permits deterministic race/PID-reuse injection, not evidence of
simultaneous physical-device networking. Existing Android fixture and RN 0.70/iOS
Simulator evidence retains its original scope. Physical iOS, physical-device LAN,
Windows/Linux packaging and untested RN/OS combinations remain outside those claims.
