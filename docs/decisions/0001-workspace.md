# Decision 0001: Workspace, processes, and compatibility isolation

Status: accepted for the initial implementation.

## Context

BKB combines a modern Electron application, privileged device tooling, a shared
message protocol, and an SDK targeting historical React Native runtimes. These
components need coordinated development without sharing all runtime requirements.

## Decision

- Use pnpm 10.27.0 workspaces with desktop, agent, protocol, and SDK boundaries.
- Launch the agent using Electron utilityProcess. Main/preload/renderer remain
  separate source environments; the renderer has no Node integration.
- Use versioned, validated request/reply messages between main and agent and a
  narrow preload API. SDK connections use a separately paired WebSocket handshake.
- Scope routing by workspace and runtime, independent of active UI selections.
  A projectId can be shared by worktrees while their tokens/workspaceIds differ.
- Keep protocol runtime validators in desktop/agent. The SDK bundles only the
  dependency-free wire constants/types it needs, with ES2015 output and standalone declarations.
- Keep historical fixtures outside root workspace installs and test packed SDK
  artifacts. Pin their environments independently.
- Keep adapters as focused owning-package modules initially. Add native packages
  or legacy/modern splits only when actual toolchain constraints require them.
- Version desktop, public SDK, and protocol compatibility independently. Initial
  workspace/package development version is 0.1.0; no public release has been published.

## Consequences

Cross-boundary changes can be tested together while the SDK remains independently
installable. Build configuration is explicit per environment. Fixture setup costs
more than sharing the root install, but prevents modern dependency resolution from
hiding historical compatibility failures.

The first agent uses bounded in-memory capture and local project configuration.
Durable event/session storage, LAN pairing, native process binding, and full protocol
capability negotiation are later tasks, not implied by the initial handshake.

## Verification

Dependency-cycle/boundary checks and the standalone SDK artifact test enforce the
initial isolation. The desktop smoke test launches a utility process and receives
real custom SDK events through it. Native compatibility still requires each fixture's
own execution evidence.
