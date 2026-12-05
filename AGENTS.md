# BKB project instructions

## Engineering standards

Current scope excludes all profiling and user-facing diagnostic export. Diagnostic
history is bounded and temporary in memory, with Clear; do not add cross-restart
history persistence. Saved connection/editor preferences and build artifacts are separate. Follow the revised `docs/PLAN.md` and
`docs/DEVELOPMENT-TOOLS.md` for Assets, read-only Storage and Re-renders.
Historical profiling probes/docs do not authorize new profiling work. Re-render
change/count diagnostics must not start profiler recordings. Preserve the generic
SDK log/table/span API. The core SDK never imports storage or image libraries; the Babel
plugin detects installed ones and `@bkbdev/core/register` opens a separate Storage
connection for them (decision 0007, revised by decision 0011). There is no Images tab: image
requests are shown in Network and BKB shows no image previews (decision 0011).
Captured app values are shown as they are, never redacted or withheld (decision 0009);
keep only BKB's own pairing and LAN tokens private.
Inspect is supported on Hermes only; other engines get a disabled toggle and no inspector
activity (decision 0010).

Before scaffolding or changing application code, read
[`docs/ENGINEERING.md`](docs/ENGINEERING.md) and the relevant scope in
[`docs/PLAN.md`](docs/PLAN.md). Read [`docs/TYPESCRIPT.md`](docs/TYPESCRIPT.md) for
TypeScript, protocol, SDK, and Electron work. Read [`docs/NATIVE.md`](docs/NATIVE.md)
for Android/iOS/macOS, device tooling, native modules, and overlay work.
Apply these standards to human and AI contributions.

The owner-approved 2026-11-19 workflow revision is [docs/DESKTOP-DX.md](docs/DESKTOP-DX.md).
The 2026-11-21 [UX redesign](docs/UX-REDESIGN.md) ([decision 0004](docs/decisions/0004-ux-redesign.md))
replaces Sticker with Graphite (renderer migrated in BKB-099). S7 artifact analysis is a baseline,
not completion of the visual Asset Explorer. Complete BKB-089 through
BKB-098 before moving to S9. Console evolves Logs and combines JS/Metro/custom SDK
sources; Native Logs is separate. No Metro Output destination. Planned Refresh and
its configurable shortcut reload explicitly selected development clients, not BKB's
Electron renderer, external Metro processes or caches.

Follow [`docs/IMPLEMENTATION.md`](docs/IMPLEMENTATION.md) for execution dependencies
and [`TODO.md`](TODO.md) for task status. Update the relevant TODO items with verified
work; documentation/specifications alone do not complete implementation tasks.

For Expo discovery, SDK setup, Metro/Babel integration, native configuration, or
compatibility work, read [`docs/EXPO.md`](docs/EXPO.md). Expo is a first-class target.
Verify each advertised RN minor and Expo SDK/workflow combination; oldest/latest
fixtures alone do not prove range coverage. Expo Go is explicitly unsupported;
target app-specific development/native builds, prebuild/CNG, and bare Expo instead.

Development fixture scope is owner-limited to RN 0.70, the latest pinned Expo
development build (also covering current RN), and RN 0.62 for the lower bound.
Do not add historical Expo or other RN fixture projects without a new request.
Keep the full RN range as a support target; three fixtures do not verify every minor.
Recorded capability gaps do not prevent independent S3/product implementation.

Before planning or changing UI, read [`DESIGN.md`](DESIGN.md). It defines the
owner-approved Graphite direction, required fonts, themes, and interaction
requirements. All BKB-authored text must be at least 14 CSS px at the default scale,
including technical data, tooltips, chart labels, and metadata. Preserve that minimum
in density and zoom settings; use reflow and pane management instead of smaller text.

- Prioritize human readability and long-term maintainability.
- Apply DRY and KISS: one owner for shared rules/contracts/visual recipes, small
  explicit APIs, no speculative frameworks or abstractions for unrelated behavior.
- Repeated UI controls must use reusable primitives with real migrated consumers
  under `apps/desktop/src/renderer/ui/`. Follow DESIGN.md spacing recipes; do not
  patch primitive padding/gaps/styles separately in feature screens. Preserve
  native semantics, refs, handlers and test hooks during extraction.
- Use English for all project-authored documentation, rules, identifiers, comments,
  UI copy, diagnostics, and test descriptions. Preserve upstream licenses/notices
  and captured external data; intentional language-test fixtures are allowed.
- Keep every handwritten function at or below 80 formatted lines, including comments
  and blank lines. This includes callbacks, React components, hooks, methods, and tests.
- Use descriptive domain names, small focused modules, first-class functions, and
  explicit dependencies. Keep side effects at system boundaries.
- Implement the smallest working solution for the current scope. Do not scaffold
  unused packages, speculative abstractions, or predefined library logging adapters.
- Add automated engineering checks with the first executable scaffold. Do not claim
  standards are enforced until their checks run and pass.
- Keep desktop and legacy RN SDK build/runtime requirements separate. Validate all
  process and wire boundaries; route asynchronous work by verified target identity.
- Native collectors require explicit thread/resource ownership, idempotent cleanup,
  bounded buffers, accurate measurement scope, and verified platform capabilities.

<!-- antislop:start -->

## antislop

For UI, copy, people, mobile layout, or code comments work, read these installed skill files directly (use these paths even if a same-named global skill exists):

- Core filter, always on: `antislop`: `.codex/skills/antislop/SKILL.md`
- UI / visual: `antislop-ui`: `.codex/skills/antislop-ui/SKILL.md`
- Copy & text: `antislop-copywriting`: `.codex/skills/antislop-copywriting/SKILL.md`
- People: `antislop-human`: `.codex/skills/antislop-human/SKILL.md`
- Code comments: `antislop-code`: `.codex/skills/antislop-code/SKILL.md`
  Before starting, follow the core's "Two Usage Modes" section in strict order: explicit session instruction first, then global preference, then ask. A session instruction always wins. For a resolved mode, say `antislop active: <mode> (session override).` or `antislop active: <mode> (global preference).` once before presenting findings or making edits, using the actual mode and source. Acknowledging the user's request without naming the source does not replace this notice.
  Only an explicit choice of antislop during or after selects a session mode. A request to review, audit, or avoid file edits does not select a mode; read the global preference in that case. Another skill's mode does not select antislop's mode.
  If the mode is unresolved, ask during/after and end the response; wait for the answer before any UI review, planning, or concept. For read-only tasks, put the active-mode notice only at the start of the final answer, never in progress messages. For editing tasks, announce before the first edit and omit it from the final answer.
  To update antislop later: `npx antislop-ai --update`, or run `npx antislop-ai` and pick Overwrite them.

<!-- antislop:end -->
