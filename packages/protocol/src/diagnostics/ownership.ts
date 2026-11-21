import type { DiagnosticScope } from './common';
import type {
  DiagnosticCommand,
  DiagnosticReply,
  DiagnosticCancel,
  DiagnosticEvent,
} from './messages';

export function diagnosticScopeKey(scope: DiagnosticScope): string {
  const workspace = [scope.kind, scope.projectId, scope.workspaceId];
  return JSON.stringify(
    scope.kind === 'runtime'
      ? [...workspace, scope.targetId, scope.runtimeInstanceId]
      : [...workspace, scope.artifactId, scope.buildId, scope.sha256],
  );
}

export type DiagnosticRequestState = 'pending' | 'cancelled' | 'settled';
export type DiagnosticRejection =
  | 'request-not-pending'
  | 'invalid-clock'
  | 'expired'
  | 'request-mismatch'
  | 'operation-mismatch'
  | 'scope-mismatch'
  | 'provider-mismatch'
  | 'capture-mismatch'
  | 'capture-stopped'
  | 'baseline-mismatch'
  | 'result-mismatch';

export function getDiagnosticReplyRejection(
  request: DiagnosticCommand,
  reply: DiagnosticReply,
  state: DiagnosticRequestState,
  nowUnixMs: number,
): DiagnosticRejection | null {
  if (state !== 'pending') return 'request-not-pending';
  if (!Number.isSafeInteger(nowUnixMs) || nowUnixMs < request.issuedAtUnixMs)
    return 'invalid-clock';
  if (nowUnixMs >= request.expiresAtUnixMs) return 'expired';
  const mismatch = getDiagnosticRequestMismatch(request, reply);
  if (mismatch) return mismatch;
  if (reply.outcome.status !== 'ok') return null;
  return resultMatchesRequest(request, reply) ? null : 'result-mismatch';
}

export function getDiagnosticRequestMismatch(
  request: DiagnosticCommand,
  message: DiagnosticReply | DiagnosticCancel,
): DiagnosticRejection | null {
  if (request.command.operation !== message.operation) return 'operation-mismatch';
  return getCorrelationMismatch(request, message);
}

function getCorrelationMismatch(
  request: DiagnosticCommand,
  message: DiagnosticReply | DiagnosticCancel | DiagnosticEvent,
): DiagnosticRejection | null {
  if (request.requestId !== message.requestId) return 'request-mismatch';
  if (request.tool !== message.tool) return 'operation-mismatch';
  if (diagnosticScopeKey(request.scope) !== diagnosticScopeKey(message.scope))
    return 'scope-mismatch';
  if (
    request.provider.providerId !== message.provider.providerId ||
    request.provider.providerInstanceId !== message.provider.providerInstanceId ||
    request.provider.providerVersion !== message.provider.providerVersion
  )
    return 'provider-mismatch';
  if (request.captureId !== message.captureId) return 'capture-mismatch';
  return null;
}

export function getDiagnosticEventRejection(
  start: DiagnosticCommand,
  event: DiagnosticEvent,
  state: 'active' | 'stopped',
  currentBaselineId?: string,
): DiagnosticRejection | null {
  if (state === 'stopped') return 'capture-stopped';
  if (start.command.operation !== 'images.start' && start.command.operation !== 'renders.start')
    return 'operation-mismatch';
  const mismatch = getCorrelationMismatch(start, event);
  if (mismatch) return mismatch;
  if (event.tool === 'renders') {
    if (start.command.operation !== 'renders.start') return 'operation-mismatch';
    if (event.event.baselineId !== (currentBaselineId ?? start.command.baselineId))
      return 'baseline-mismatch';
  }
  return null;
}

function resultMatchesRequest(request: DiagnosticCommand, reply: DiagnosticReply): boolean {
  if (reply.outcome.status !== 'ok') return false;
  const result = reply.outcome.result;
  switch (request.command.operation) {
    case 'assets.analyze':
      return result.kind === 'assets.summary';
    case 'assets.page':
      return result.kind === 'assets.page' && result.entries.length <= request.command.limit;
    case 'assets.compare':
      return (
        result.kind === 'assets.comparison' &&
        diagnosticScopeKey(result.baseline) === diagnosticScopeKey(request.command.baseline)
      );
    case 'storage.list-keys':
      return result.kind === 'storage.keys' && result.keys.length <= request.command.limit;
    case 'storage.read-values': {
      const requestedKeyIds = request.command.keyIds;
      return (
        result.kind === 'storage.values' &&
        (result.truncated || result.values.length === requestedKeyIds.length) &&
        new Set(result.values.map((entry) => entry.keyId)).size === result.values.length &&
        result.values.every((entry) => requestedKeyIds.includes(entry.keyId))
      );
    }
    case 'images.start':
    case 'images.stop':
    case 'renders.start':
    case 'renders.stop':
    case 'renders.reset-baseline':
      return result.kind === 'acknowledged';
  }
}
