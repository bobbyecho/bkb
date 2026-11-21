# 0003: Align desktop inspection workflows with Buoy

Status: owner-approved plan revision.
Date: 2026-11-19.

## Context

The owner identified Buoy Desktop as the reference for developer experience,
layout and inspection depth before continuing feature implementation. Existing S7
analyzes artifacts; S8 instruments explicitly wrapped images. Those verified
foundations do not provide the desired visual inventory or automatic setup experience.

## Decision

- Keep the existing Hallmark Sticker theme and fonts. Remove the descriptive header
  subtitle and show BKB alone in the brand slot.
- Adopt the connection-to-list-to-detail workflow specified in [DESKTOP-DX.md](../DESKTOP-DX.md).
  Use shared layout/spacing primitives, side-by-side details on wide windows and
  explicit list/detail navigation when narrow.
- Make Asset Explorer the primary Assets workflow and retain S7 as Bundle Analysis.
- Prefer optional automatic image registration where versioned evidence proves it
  safe; keep an explicit limited wrapper fallback for unsupported generations.
- Prioritize this alignment before S9, preserving existing S7/S8 evidence and task IDs.
  New alignment work has separate unchecked tasks rather than implied completion.
- Evolve Logs into Console for Runtime/Metro/SDK sources, keep native application
  output in Native Logs (Logcat / Unified Logging), and add no separate Metro tool.
- Plan Refresh with configurable Cmd+R/Ctrl+R, explicit app/Metro reload scope and
  no Electron-shell reload or external process/cache reset.
- Retain workspace/multi-Metro ownership, verified device/app identity and direct
  element-to-editor navigation as explicit BKB goals. Buoy's existing device switching
  is not claimed as a unique BKB feature.
- Preserve all prior exclusions, the three-fixture policy, English project content,
  DRY/KISS, 80-line functions and minimum 14px text.

## Consequences

S7/S8 completion applies to their documented baseline only. Product readiness now
also requires the new setup, visual inventory and desktop workflow acceptance gates.
Do not start Storage merely because its old stage follows S8 numerically. No extra
Buoy feature, native compatibility claim or theme migration is authorized implicitly.

The canonical product plan is [PLAN.md](../PLAN.md), detailed workflow requirements
are in [DESKTOP-DX.md](../DESKTOP-DX.md), and execution/status remain in
[IMPLEMENTATION.md](../IMPLEMENTATION.md) and [TODO.md](../../TODO.md).
