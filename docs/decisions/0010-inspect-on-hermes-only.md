# 0010: Inspect is supported on Hermes only

Status: owner-approved on 2026-11-30. Narrows the Inspect coverage recorded in
[INSPECTOR-ACCEPTANCE.md](../INSPECTOR-ACCEPTANCE.md) (BKB-039) for the RN 0.62 JSC fixture.

## Context

Pickup (RN 0.62.0, JSC, old architecture) connected to BKB, but Inspect failed: the root view
the SDK measures reported a size of 0 x 0, and the agent closed the whole runtime connection
over the invalid result. Inspecting an old app costs support work, and the owner chose to
limit Inspect to the engine the project is built around instead of widening it.

Hermes is a support boundary, not a technical requirement. The element inspector reads native
layout through `UIManager` and source locations from the Babel plugin; neither depends on the
JavaScript engine, and the JSC fixture passed the earlier acceptance run.

## Decision

1. Inspect is supported when the app reports `engine: 'hermes'`. Any other engine is
   unsupported, and so is an app that does not report its engine (an SDK older than this
   decision).
2. The SDK reports its engine in the runtime metadata (Hermes through `HermesInternal`, any
   other engine as `unknown`). Without Hermes it starts no inspector: no root wrapper, no
   `inspector` in the hello, no answers to inspector commands.
3. The agent applies the same rule through `inspectorSupport` in `@bkb/protocol`, so an older
   SDK that still announces an inspector is not registered either. The target keeps no
   inspector instance, its `inspector` capability is `unavailable` with the reason, and no
   `measure` or `inspect` command is sent.
4. The desktop app disables the Inspect toggle with the reason in its tooltip and shows the
   reason as a one-line red note at the top of the device panel. Nothing inspector-related starts on its
   own for such an app: no prepare step when the screen appears, no `uiautomator dump`, no hover
   requests.
5. Preview (Interact), Console, Network, Reload and every other feature are unchanged.

## Consequences

- The RN 0.62 JSC rows of INSPECTOR-ACCEPTANCE are history: Inspect is not offered there.
  RN 0.70 (Hermes, Paper) and Expo 58 (Hermes, Fabric) keep it.
- An app on an SDK without the engine report loses Inspect until `@bkbdev/core` is updated and
  the app reloaded.
- Smoke scripts that run an inspector scenario against `rn-062` no longer apply; the default
  fixtures of those scripts are Hermes.
- Widening the boundary later means changing `inspectorSupport` only.
