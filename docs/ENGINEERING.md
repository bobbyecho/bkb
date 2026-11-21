# BKB engineering standards

These standards apply from the first scaffold to all handwritten code, whether
contributed by a person or an AI agent. Engineers must be able to read, test,
change, and maintain the code without access to previous AI conversations.

Current status: the initial workspace enforces formatting, strict TypeScript,
typed lint, import boundaries, dependency cycles, and the 80-line function policy.
The CI workflow is configured; hosted execution has not been verified.

## 1. Project language

- Write project documentation, rules, identifiers, comments, UI copy, diagnostics,
  and test descriptions in English. New project-authored content follows this rule.
- Preserve third-party licenses, upstream notices, externally captured logs, payloads,
  and source text exactly where fidelity matters. These are data, not authored copy.
- Non-English fixture values are allowed when they explicitly test Unicode or
  application data handling; explain their purpose in English.

## 2. Human readability

- A reviewer must be able to determine a function's purpose, input origins, state
  changes, and side effects from its names, types, and control flow.
- Prefer straightforward implementations. Avoid dense one-liners, nested ternaries,
  and elaborate generic types that do not clarify an actual contract.
- Give each function one responsibility. Separate parsing, validation, transformation,
  persistence, and orchestration when they have distinct rules or lifecycles.
- Use guard clauses for invalid/terminal conditions and keep the normal path readable.
- Place necessary complexity in clearly named modules with documented contracts and
  verifiable reasons for their design.

## 3. Maximum 80 lines per function

- Every handwritten function must be at most 80 lines after formatting.
- Count from the first declaration/signature line through the closing line, including
  blank lines and comments. Nested function lines count toward the outer function;
  nested functions are checked independently as well.
- Apply the limit to named/arrow functions, callbacks, methods, constructors, hooks,
  React components including JSX, and test callbacks.
- Exclude generated/vendor code only through documented paths. Handwritten code
  cannot be placed there to bypass checks.
- Split by domain responsibility. Avoid meaningless `step1` helpers. Single-use
  helpers are appropriate when their names expose a useful domain operation.
- Do not pack statements onto one line, remove necessary comments, or disable lint
  to satisfy the limit. Reconsider the data model or contract when sensible extraction fails.
- Changing this limit requires an explicit project policy decision, not an undocumented
  local exception. [ESLint function-length rule](https://eslint.org/docs/latest/rules/max-lines-per-function)

## 4. Lean and tidy code

- Implement current acceptance criteria. Add dependencies only when their benefits
  justify maintenance and compatibility costs.
- Avoid speculative internal frameworks, base classes, factories, registries, or
  plugin systems. Required target/runtime registries have explicit ownership and lifecycle.
- Remove unused code, imports, exports, abandoned placeholders, and development artifacts.
- Introduce abstractions for real shared behavior or an actual isolation boundary.
  Similar-looking code does not necessarily represent the same concept.
- Tidy the area being changed. Keep broad refactors separate from small feature work
  so reviewers can assess each independently.
- Create folders/packages when working functionality needs them. PLAN describes
  architectural direction rather than a requirement to create empty packages.

### DRY and KISS across the project

- DRY: give shared business rules, validation schemas, protocol contracts and UI
  recipes one clear owner. Reuse that owner instead of maintaining copies that drift.
- KISS: choose the smallest readable solution for the current behavior. Prefer plain
  functions, normal React composition and explicit data flow over internal frameworks.
- Extract repeated behavior or a real reusable contract. Do not generalize unrelated
  feature code merely because its syntax looks similar, or create unused abstractions.
- Repeated UI controls use shared primitives inside `apps/desktop/src/renderer/ui/`.
  Introduce each primitive with real migrated consumers; do not scaffold an empty UI kit.
- Primitives own visual/state/accessibility recipes; feature modules own business
  behavior. Keep primitive APIs small, typed and semantic, with native attributes/refs
  where useful. Do not create universal form builders or arbitrary style prop bags.
- Shared tokens and spacing recipes in DESIGN.md own padding, gaps, type and states.
  A feature cannot override a primitive's internal padding or copy its styling.
  Change one named shared variant and verify its affected consumers instead.
- Preserve existing handlers, identifiers, test hooks and keyboard behavior during
  extraction. Run checks for changed shared behavior and actual affected feature flows.
- Reuse never relaxes the 80-line function limit, strict typing, validation or explicit
  lifecycle cleanup. A new package is justified by actual independent consumers or
  build/runtime boundaries, not by the word reusable alone.

## 5. First-class functions and side effects

- Prefer plain functions and composition for transformations and focused behavior.
  Pass functions as dependencies/callbacks or return them where this clarifies ownership.
- Inject dependencies at meaningful boundaries, such as clocks, transports, command
  runners, and event sinks. Do not pass service containers through every function.
- Separate pure logic such as log normalization from ADB, sockets, filesystem,
  Electron IPC, and persistence.
- Use classes when resource ownership or instance lifecycle becomes clearer.
  Avoid inheritance hierarchies created only to share helpers.
- Use explicit loops when clearer or needed for throughput; map/filter/reduce chains
  and currying are optional tools, not a required style.
- Every subscription, timer, child process, and transport has an owner and cleanup
  operation. Cancellation and failure behavior belong in its contract.

## 6. Names and domain vocabulary

- Use consistent English identifiers and domain terminology across protocol, agent,
  SDK, and UI modules.
- Function names describe actions and objects: `resolveProjectRoot`,
  `bindRuntimeToDevice`, `normalizeNativeLog`, `stopProfileRecording`.
- Variables describe their contents: `selectedDeviceId`, `metroEndpoint`,
  `runtimeConnection`, `recordingStartedAt`.
- Avoid context-free names such as `data`, `temp`, `obj`, `handler`, or `manager`.
  Established abbreviations such as URL, PID, IPC, SDK, and RN are acceptable.
- Name booleans clearly: `isConnected`, `hasSourceLocation`, `canStartRecording`.
  Include units in numeric names such as `timeoutMs` and `payloadSizeBytes`.
- Distinguish project, workspace, device, target, process, and runtime identities.
  Avoid a generic `id` where the kind of identity is ambiguous.

## 7. Module structure and contracts

- Group by feature/responsibility. Avoid catch-all `utils` folders with unclear ownership.
- Keep dependencies acyclic. Domain/protocol modules do not import UI or Electron;
  SDK packages do not depend on desktop runtimes.
- Export only the API consumers need. Specify input/output types at public APIs,
  IPC, protocol boundaries, and package boundaries.
- Follow [TypeScript rules](TYPESCRIPT.md) for compiler settings, validation,
  asynchronous operations, and SDK build isolation.
- Follow [native integration rules](NATIVE.md) before introducing platform code,
  device tooling, network interceptors, or native profiling.
- Model distinct states explicitly rather than requiring readers to infer valid
  combinations of booleans and optional fields.
- Scope connection/routing state to its workspace and target. Active UI selection
  must not determine an event's identity or an asynchronous command's destination.
- Protocol and public SDK changes require versioning, compatibility decisions, and
  migration notes appropriate to their impact.

## 8. Comments and documentation

- Explain constraints, invariants, reasons, and non-obvious workarounds. Do not
  repeat signatures or narrate obvious statements.
- Keep comments concise. Put substantial architectural rationale in linked documentation.
- Record consequential cross-package decisions, alternatives, and maintenance
  implications in a short decision record when the decision is made.
- Document public SDK inputs/outputs, failure behavior, lifecycle, usage examples,
  and verified compatibility limits.

## 9. Scaffolding and automated checks

The first executable scaffold must include:

- Pinned package-manager/runtime versions, a lockfile, and setup instructions.
- A shared formatter and lint checks evaluated against formatted code.
- Strict TypeScript checking and unused-symbol/import detection.
- An 80-line function check, counting comments/blank lines and IIFEs in JS/TS.
  Native code receives parser-based checks when that code is introduced. Verify
  checker behavior with multiline signatures and nested functions.
- Dependency-cycle and package-boundary checks.
- Root `format:check`, `lint`, `typecheck`, `test`, and `build` commands that run
  actual checks; no success stubs.
- Pull-request CI running these checks. Add platform-specific jobs where required
  and report environments that have not been verified.
- Instructions for running the app, adding a module/adapter, and checking a clean checkout.

Do not install application packages or tooling solely for this documentation change.
These requirements become acceptance gates when the executable scaffold is built.
Language-specific tool choices must support the pinned toolchain; do not force a
modern formatter/compiler into an incompatible legacy fixture.

## 10. Testing and maintainability review

- Test risky behavior and contracts: multi-project routing, device binding, protocol
  validation, cleanup, reconnect, and the SDK's disabled production mode.
- Exercise important boundaries with integration tests. Mocks alone do not establish
  support for a real device, native tool, or RN version.
- Avoid tests that copy implementation details. Documentation-only changes do not
  require new application tests.
- A reviewer must be able to find entry points, follow data flow, identify resource
  ownership, and understand failures without previous AI conversations.
- Check whether a feature can be changed in its own modules without editing unrelated
  components. Revisit coupling and boundaries if changes spread widely.
- Passing lint and function-length checks is insufficient on its own. Human review
  also evaluates naming, control flow, coupling, and the usefulness of abstractions.

A change is ready when it meets scope, respects function limits, has clear dependency
and resource ownership, documents its actual contracts, and passes relevant checks.
Report checks that could not run and why.
