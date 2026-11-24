# TypeScript rules

Status: the initial workspace has strict per-environment compiler and lint configurations.
These policy choices use the linked official documentation. Apply them together with
[engineering standards](ENGINEERING.md); the 80-line function limit remains mandatory.

## 1. Compiler baseline and build environments

Enable these checks in the shared TypeScript baseline:

```json
{
  "compilerOptions": {
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "exactOptionalPropertyTypes": true,
    "noImplicitOverride": true,
    "noImplicitReturns": true,
    "noFallthroughCasesInSwitch": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "forceConsistentCasingInFileNames": true
  }
}
```

`strict` includes unknown catch variables. Indexed access and exact optional-property
checks are additional explicit requirements: array/map lookups can be missing, and
omitting a field is not necessarily equivalent to assigning `undefined`.
[Compiler options](https://www.typescriptlang.org/tsconfig/),
[indexed access](https://www.typescriptlang.org/tsconfig/noUncheckedIndexedAccess.html),
[optional properties](https://www.typescriptlang.org/tsconfig/exactOptionalPropertyTypes.html).

- Separate configurations for Electron main, preload, renderer, agent, protocol,
  SDK, and fixtures. Share checks, not an indiscriminate set of environment globals.
- Renderer code must not gain Node privileges merely because Node types are available
  elsewhere. SDK code must not accidentally import Node/Electron implementations.
- Select `module`, `moduleResolution`, `target`, and `lib` per actual runtime/bundler.
  Pin compatible compiler/tool versions instead of copying one config everywhere.
- Use `import type` for type-only dependencies. Match package exports and declaration
  output to the module formats actually supported and tested.
- Use project references when package dependencies need independent build/check
  boundaries; do not introduce references merely to increase configuration structure.
- Type checking is separate from transpilation. A successful bundler build alone
  does not satisfy `typecheck`.

## 2. Public contracts and runtime validation

- Explicitly type exported APIs and cross-package input/output. Infer local values
  when inference makes the code clearer; avoid annotating every local variable.
- Use `unknown` for external data and narrow it using runtime validation. TypeScript
  types alone do not validate WebSocket, IPC, CLI, database, or imported-session data.
- Maintain a canonical runtime schema for each versioned wire contract and derive
  its TS type where practical. Keep domain objects separate when their invariants differ.
- Reject unsupported protocol versions and enforce payload size/depth limits before
  accepting large or recursive input. Parse failures have structured diagnostics.
- Use discriminated unions for connection state, capabilities, event scopes, and
  profiler lifecycle. Require the fields appropriate to each variant.
- Keep a small, documented identity vocabulary. Use branded ID types at internal
  routing/command boundaries when they prevent project/device/runtime mixups;
  revalidate strings when crossing a wire boundary.
- Keep runtime handles, class instances, Errors, Dates, BigInts, and circular graphs
  out of JSON contracts. Encode them deliberately and preserve units/clock domains.
- Prefer simple generics and named domain types. Avoid reusable type machinery that
  makes a concrete protocol harder to read or its declarations harder to consume.

## 3. Assertions and escape hatches

- Disallow explicit `any` and unsafe `any` assignment, calls, member access, arguments,
  and returns in application-owned code. Isolate unavoidable third-party typing gaps
  behind narrow, validated wrappers.
- Do not use `as unknown as`, unchecked non-null assertions, or broad casts to bypass
  a failed contract. Fix the model or validate the value.
- Use `satisfies` for configuration shape checking where useful and supported by
  the chosen compiler. Prefer inference over redundant assertions.
- Avoid `@ts-ignore`. A necessary `@ts-expect-error` requires a specific explanation
  and a tracking/removal condition; it must not hide a genuine application defect.
- Exceptions for third-party declaration problems must be narrowly scoped and recorded.
  Do not weaken the shared compiler baseline to silence one dependency.
  Recorded exception: `tsconfig.node.json` sets `skipLibCheck` because zustand's `devtools`
  declaration uses `Window`, a DOM global the Node project deliberately does not load. It only
  skips checking dependency declaration files in that one project; BKB's own sources are still
  checked in full (BKB-138).

## 4. Asynchronous behavior and resource ownership

- Every Promise is awaited, returned to an owner, or deliberately detached with a
  rejection handler and lifecycle owner. `void promise` does not handle rejection.
  [Floating promises](https://typescript-eslint.io/rules/no-floating-promises/).
- Do not pass an async callback into a void-returning event API without handling
  rejection. Use a named boundary wrapper that reports errors in the correct target
  scope. Avoid async `forEach` for work that requires awaiting.
  [Misused promises](https://typescript-eslint.io/rules/no-misused-promises/).
- Model cancellation explicitly. Use AbortSignal where available in desktop code;
  use a compatible internal mechanism in SDK builds that lack that API.
- Cancellation must clean up the underlying timer, process, subscription, or socket.
  Timing out a Promise alone does not stop the underlying operation.
- Capture target identity before scheduling work. Validate target generation after
  awaiting when results could arrive after a reload, disconnect, or selection change.
- Limit concurrent commands and retries. Use retry backoff and bounded queues with
  visible loss counters; avoid unbounded Promise.all over a log/device stream.
- Handle expected failures as typed domain outcomes; preserve useful causes when
  reporting unexpected errors. Do not swallow failures or convert them into fake success.
- SDK logging remains best effort: internal capture/serialization failures are contained
  without breaking the app's original operation. Report SDK health through bounded diagnostics.

## 5. Electron, agent, and UI boundaries

- Keep privileged device/process/filesystem operations in the main process or agent.
  Renderer code invokes named capabilities through a narrow preload API.
- Validate IPC input and sender identity at the receiving boundary even when both
  sides share TS types. Enforce target authorization in the privileged receiver.
- Do not expose `ipcRenderer`, arbitrary channel names, shell commands, or filesystem
  access directly through the preload bridge. Release event listeners on unsubscribe.
- Enable sandboxing/context isolation and disable renderer Node integration. Keep
  CSP/navigation/new-window policy explicit. Treat logs and imported traces as data.
  [Electron security guidance](https://www.electronjs.org/docs/latest/tutorial/security).
- Keep UI state distinct from connection registries. UI selection cannot reroute
  events, change the ownership of a recording, or supply identity missing from an event.
- React effects clean up subscriptions and stale async work. Components do not open
  privileged sockets or spawn native processes as render-time side effects.

## 6. Legacy React Native SDK output

Apply the [Expo support plan](EXPO.md) as well when building/testing Expo targets.
Verify packed SDK installation in each advertised Expo SDK/client workflow and
compose with Expo's Metro/Babel setup rather than replacing its defaults.

- Modern TypeScript may be used to author the SDK, but emitted JS, package exports,
  runtime APIs, and dependencies must work with each advertised RN/Metro/engine fixture.
- Do not publish syntax that RN 0.62's parser cannot consume. Inspect the packaged
  artifact and run its emitted code with the oldest supported fixtures.
- TypeScript `target` does not add runtime APIs. New APIs require a verified fallback
  or an explicit compatible dependency; avoid broad global polyfills.
- Avoid mandatory modern RN, browser, Node, or New Architecture APIs in the SDK core.
  Keep native helpers and capture features optional.
- SDK declarations must parse with the oldest consumer TypeScript version the package
  explicitly supports. RN runtime compatibility does not prove declaration compatibility.
  Record these as separate entries in the compatibility manifest.
- Keep imports side-effect free where practical. Disabled initialization opens no
  sockets/timers, patches no globals, and initializes no native collectors.
- Test actual production configuration and package contents. Do not assume the
  `__DEV__` guard or tree shaking alone removes instrumentation.

## 7. Lint policy and adoption

Use a pinned typed-lint configuration as a starting point and review upgrades.
Recommended typed configurations offer a stable baseline; stricter presets require
deliberate review because some evolve outside major releases.
[typescript-eslint configurations](https://typescript-eslint.io/users/configs/).

Enable or explicitly configure:

- `no-explicit-any` and the `no-unsafe-*` boundary rules.
- `no-floating-promises`, `no-misused-promises`, and `await-thenable`.
- `switch-exhaustiveness-check` for discriminated domain state.
- `consistent-type-imports` and checks for unused symbols/imports.
- `ban-ts-comment` with explained, narrow expected-error allowances.
- `no-non-null-assertion` in application code.
- The following shared ESLint length policy:

```json
{
  "max-lines-per-function": [
    "error",
    { "max": 80, "skipBlankLines": false, "skipComments": false, "IIFEs": true }
  ]
}
```

The workspace lint configuration implements these requirements. Keep rule versions
compatible, verify behavior with representative AST fixtures, and run format
checking before evaluating formatted function length.
[Function-length options](https://eslint.org/docs/latest/rules/max-lines-per-function).

Do not add rules for stylistic novelty. Add checks that prevent demonstrated bugs,
protect boundaries, or enforce the user's readability requirements.
