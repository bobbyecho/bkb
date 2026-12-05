# 0002: Replace profiling with development inspection tools

Status: owner-requested scope change; detailed replacement plan ready for verification.
Date: 2026-11-18.
The Images tool was retired by [decision 0011](0011-network-images-replace-images-tab.md).

The owner excludes all profiling for now and requests Assets/bundle size,
Images/image loads, Storage/key-values, and Re-renders with on-screen boxes,
render reasons, before/after values and count-based sorting.

## Decision

- Remove React/CPU/heap/native-memory/battery/energy profiling and profiler trace
  import/export from active implementation, estimates, acceptance and release gates.
- Preserve historical evidence and original task IDs in an explicitly archived plan.
  Existing prototype code is not removed by a planning-only change; BKB-061 removes
  profiling from default native validation as the first implementation task.
- Add artifact-based bundle analysis, runtime image load diagnostics, read-only
  storage inspection, and React change/count diagnostics. Re-renders does not start
  a React profiler or expose duration/flamegraph output.
- Plan AsyncStorage as the first read-only Storage provider. Generic custom logging
  remains unchanged; predefined library logging adapters remain deferred.
- Count committed re-renders, separate mounts, label parent attribution confidence,
  show unavailable before/after values honestly, and require an actual on-device
  overlay. Coalescing visual boxes must not silently change recorded counts.
- Retain the standalone Electron architecture, existing debugger features, editor/
  shortcut preferences, Expo development-build support and Expo Go exclusion.
- Keep exactly the RN 0.70, latest pinned Expo/current RN and RN 0.62 fixture projects.
  Extend their scenarios; do not restart a broader fixture investigation.

## Consequences

The old profiler schedule/total estimates are superseded. Render observer/value
visibility and on-device geometry remain technical risks, especially on legacy JSC.
Storage provider/native enumeration limits and image event coverage must be explicit.
Bundle analysis needs artifact provenance rather than a running device. None of the
four replacement tools has runtime verification yet.

The canonical active documents are [PLAN.md](../PLAN.md),
[DEVELOPMENT-TOOLS.md](../DEVELOPMENT-TOOLS.md),
[IMPLEMENTATION.md](../IMPLEMENTATION.md), and [TODO.md](../../TODO.md).

The later [desktop experience decision](0003-desktop-dx-alignment.md) extends these
requirements without discarding the subsequently verified S7/S8 baseline evidence.
