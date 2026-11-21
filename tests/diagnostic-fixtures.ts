import {
  diagnosticCommandSchema,
  diagnosticReplySchema,
} from '../packages/protocol/src/diagnostics';
import type { DiagnosticCommand, DiagnosticReply } from '../packages/protocol/src/diagnostics';

export const runtimeScope = {
  kind: 'runtime',
  projectId: 'project',
  workspaceId: 'workspace',
  targetId: 'target',
  runtimeInstanceId: 'generation-1',
};
export const artifactScope = {
  kind: 'artifact',
  projectId: 'project',
  workspaceId: 'workspace',
  artifactId: 'artifact',
  buildId: 'build',
  sha256: 'a'.repeat(64),
};
export const envelope = {
  diagnosticsVersion: 1,
  requestId: 'request',
  captureId: 'capture',
  provider: {
    providerId: 'provider',
    providerInstanceId: 'provider-generation-1',
    providerVersion: '1.0',
  },
};
export const measurement = {
  platform: 'android',
  buildMode: 'production',
  format: 'javascript',
  basis: 'file-bytes',
};
const commands = {
  assets: { operation: 'assets.analyze' },
  images: { operation: 'images.start' },
  storage: { operation: 'storage.read-values', keyIds: ['requested-key'] },
  renders: { operation: 'renders.start', baselineId: 'baseline', overlay: { mode: 'off' } },
};
const results = {
  assets: { kind: 'assets.summary', measurement, bundleBytes: 100, attribution: 'unavailable' },
  images: { kind: 'acknowledged' },
  renders: { kind: 'acknowledged' },
  storage: {
    kind: 'storage.values',
    values: [{ keyId: 'requested-key', status: 'missing' }],
    truncated: false,
  },
};

export function diagnosticRequest(tool: keyof typeof commands): DiagnosticCommand {
  return diagnosticCommandSchema.parse({
    ...envelope,
    type: 'command',
    tool,
    scope: tool === 'assets' ? artifactScope : runtimeScope,
    issuedAtUnixMs: 1000,
    expiresAtUnixMs: 2000,
    command: commands[tool],
  });
}

export function diagnosticReply(request: DiagnosticCommand): DiagnosticReply {
  return diagnosticReplySchema.parse({
    ...envelope,
    type: 'reply',
    tool: request.tool,
    scope: request.scope,
    operation: request.command.operation,
    outcome: { status: 'ok', result: results[request.tool] },
  });
}
