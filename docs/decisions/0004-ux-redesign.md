# 0004: Graphite workbench, live inspector and zero-install setup

Status: owner-approved plan revision.
Date: 2026-11-21.

## Context

An Electron walkthrough of every destination with the RN 0.70 fixture on an Android
emulator found that each tool replaces the whole workspace, inspection needs a
four-step capture flow with a 15-second frame, setup text dominates the primary
surface, Console shows about six events per screen, and connecting an app needs six
manual steps. The owner found the result hard to use for daily debugging. Evidence
and the full plan are in [UX-REDESIGN.md](../UX-REDESIGN.md).

## Decision

1. Replace the Hallmark Sticker theme with **Graphite**: Vercel-inspired neutral
   surfaces, off-white instead of pure white, semantic button variants, and BKB pink
   reserved for the inspected element and focus. This supersedes the Sticker
   reconfirmation of 2026-11-19 in [0003](0003-desktop-dx-alignment.md).
2. Use Geist Sans for interface text and keep Geist Mono for technical content.
   Retire Sofia Sans and Bowlby One SC after migration.
3. Allow 32 px toolbar/filter controls and 36 px default controls in place of the
   48 px default. The 14 px minimum text size is unchanged.
4. Allow input forwarding from the live preview to the bound device only. The live
   inspector replaces the capture-frame workflow when delivered.
5. The owner provides the Apple Developer ID for signing and notarizing the `.dmg`.
   Credentials stay in the owner's environment, never in the repository.
6. Connect project may write `bkb.local.json` and offer a `.gitignore` entry.
7. Rename Connections to Setup.

Delegated to the implementer and recorded in UX-REDESIGN.md: emulator gRPC for
Android Emulator streaming and input, a bundled scrcpy server jar for physical
Android, a bundled signed macOS helper for iOS Simulator, and tool discovery that
does not depend on the shell `PATH`.

## Consequences

- [DESIGN.md](../../DESIGN.md) now specifies Graphite. The renderer still ships Sticker
  until the theme migration task is delivered; Sticker evidence stays historical.
- [DESKTOP-DX.md](../DESKTOP-DX.md), [ELEMENT-INSPECTOR.md](../ELEMENT-INSPECTOR.md)
  and [PREVIEW.md](../PREVIEW.md) carry revision notes that point to the new plan.
- New unchecked tasks BKB-099 through BKB-107 track delivery in [TODO.md](../../TODO.md).
  A signed release `.dmg` remains BKB-058 under the existing S11 hold.
- All prior exclusions stay: no profiling, no diagnostic export, three fixtures only,
  Expo Go unsupported, physical iOS preview unsupported, English project content,
  DRY/KISS and the 80-line function limit.
