# Archived profiling plan

Superseded by the owner-requested scope change on 2026-11-18.
These sections preserve historical proposals and task IDs. They are excluded
from current delivery, execution order, release gates, and estimates. Existing
probe evidence remains historical evidence. Do not resume this work without a
new scope request.

### E. Profiling

Keep React, memory, and energy views distinct; JS CPU profiling is separate from
React render duration.

| Profiler               | Integration                                                  | Target output                                                               |
| ---------------------- | ------------------------------------------------------------ | --------------------------------------------------------------------------- |
| React                  | Matching DevTools backend; opt-in `<Profiler>` subtree       | Commits, render duration, component tree/flamegraph where supported         |
| JS CPU                 | Hermes/runtime sampling where available                      | CPU profile and call tree                                                   |
| JS memory              | Runtime heap capabilities                                    | Heap usage, snapshots, allocation sampling where supported                  |
| Android native memory  | `dumpsys meminfo`/native helper                              | Available PSS/RSS/categories with units and provenance                      |
| iOS native memory      | Native helper and Instruments                                | Process footprint/samples; allocation traces after integration verification |
| Android battery/energy | Batterystats and Perfetto/power rails where available        | Session deltas, wakelocks/background activity, supported energy metrics     |
| iOS battery/energy     | Instruments/Power Profiler; `xctrace` automation after spike | Trace summaries and activity correlation supported by the toolchain         |

Measurement requirements:

- Preserve the distinct units and scopes of JS heap, PSS, RSS, and footprint.
- Development builds have overhead. Record build mode and collector configuration
  in every session; native measurements may run independently of JS collection.
- Android power rails require supported hardware/OS. Rail measurements are generally
  device-scoped; label application attribution accurately. [S7]
- iOS Power Profiler requires iOS/iPadOS 26 or later. Recording/charging conditions
  affect results; power-impact values must not be equated across device models. [S8]
- Older iOS versions use capability detection for available Instruments integrations
  and trace opening/import. Determine automation coverage during the spike.
- Battery percentage decline must not be labeled precise application energy use.
- Do not reset global batterystats automatically; prefer session baselines/deltas.
- Align timelines using monotonic timestamps and per-connection clock-offset estimates.
  Retain clock uncertainty rather than implying perfect cross-device ordering.
- Preserve raw traces as artifacts. Electron summaries do not need to replace all
  analysis features in Instruments or Perfetto.

### S7: React, CPU, and memory profiling

Introduce the recording lifecycle, target-scoped artifacts, versioned React DevTools
integration, commit analysis, available JS CPU/heap capture, and native process memory.
Keep units, clocks, overhead, build mode, and raw evidence visible. Provide readable
tables/details where chart labels cannot fit at 14px.

Exit gate: controlled workloads produce reproducible recordings; stop/cancel/disconnect
clean up resources; unsupported metrics remain unavailable. Switching UI selection
does not transfer recordings. Compare artifacts in independent/native viewers.

### S8: Battery and energy profiling

Implement physical-device Android and Apple tool integrations from the S2 findings.
Add recording locks, session baselines, trace artifacts, imports/exports, and supported
summaries. Distinguish system/rail metrics from actual application attribution.

Exit gate: supported hardware produces trace-backed results with known measurement
conditions. No energy claims come from emulator battery simulation or percentage
decline alone. No global history reset or unrelated process termination is automatic.

## S7: React, CPU, and memory profiling

- [ ] BKB-044: Implement target-scoped recording lifecycle, cancellation, resource locks, clock domains, metadata, and raw artifacts.
- [ ] BKB-045: Integrate version-compatible React commit profiling, component/call-tree views, and opt-in subtree fallback where appropriate.
- [ ] BKB-046: Implement supported runtime CPU/heap capture with remote-handle cleanup and explicit unsupported capability states.
- [ ] BKB-047: Implement distinct Android/iOS native process-memory collectors and label metric source, unit, scope, and sampling interval.
- [ ] BKB-048: Implement 14px-readable profile charts/details and verify controlled workloads, overhead, artifact interpretation, and recording ownership during switching.

## S8: Battery and energy profiling

- [ ] BKB-049: Implement supported physical-Android battery/energy capture with session baselines and correct device/app attribution.
- [ ] BKB-050: Implement supported Apple Instruments/Power Profiler capture or trace import/export with verified toolchain and measurement conditions.
- [ ] BKB-051: Implement readable energy views, provenance, capability reasons, and device-wide recording conflict handling.
- [ ] BKB-052: Verify raw trace results on physical hardware, safe cancellation/cleanup, and absence of fake emulator or percentage-derived app energy claims.

[S7]: https://developer.android.com/studio/profile/power-profiler
[S8]: https://developer.apple.com/documentation/xcode/measuring-your-app-s-power-use-with-power-profiler
