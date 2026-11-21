import type {
  ImageCaptureCommand,
  ImageProvider,
  ImageScope,
} from '../../../protocol/src/image-provider';

function object(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object'
    ? (value as Record<string, unknown>)
    : undefined;
}
function identifier(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 256;
}
export function readyImageScope(value: unknown): ImageScope | undefined {
  const input = object(value);
  const scope = object(input?.imageScope);
  if (
    input?.type !== 'ready' ||
    scope?.kind !== 'runtime' ||
    !identifier(scope.projectId) ||
    !identifier(scope.workspaceId) ||
    !identifier(scope.targetId) ||
    !identifier(scope.runtimeInstanceId)
  )
    return undefined;
  return {
    kind: 'runtime',
    projectId: scope.projectId,
    workspaceId: scope.workspaceId,
    targetId: scope.targetId,
    runtimeInstanceId: scope.runtimeInstanceId,
  };
}
export function parseImageCommand(
  value: unknown,
  scope: ImageScope | undefined,
  providers: ImageProvider[],
): ImageCaptureCommand | undefined {
  const input = object(value);
  if (
    !scope ||
    input?.type !== 'command' ||
    input.tool !== 'images' ||
    input.diagnosticsVersion !== 1
  )
    return undefined;
  const receivedScope = object(input.scope);
  if (
    !receivedScope ||
    Object.keys(scope).some((key) => Reflect.get(scope, key) !== receivedScope[key])
  )
    return undefined;
  const receivedProvider = object(input.provider);
  const provider = providers.find(
    (item) =>
      item.providerId === receivedProvider?.providerId &&
      item.providerInstanceId === receivedProvider.providerInstanceId &&
      item.providerVersion === receivedProvider.providerVersion,
  );
  if (!provider || !identifier(input.requestId) || !identifier(input.captureId)) return undefined;
  const operation = object(input.command)?.operation;
  if (operation !== 'images.start' && operation !== 'images.stop') return undefined;
  const { issuedAtUnixMs, expiresAtUnixMs } = input;
  if (
    typeof issuedAtUnixMs !== 'number' ||
    typeof expiresAtUnixMs !== 'number' ||
    !Number.isFinite(issuedAtUnixMs) ||
    !Number.isFinite(expiresAtUnixMs) ||
    expiresAtUnixMs <= issuedAtUnixMs ||
    expiresAtUnixMs - issuedAtUnixMs > 60000
  )
    return undefined;
  // Deadlines use the agent clock. A device wall clock may differ from the desktop.
  return {
    diagnosticsVersion: 1,
    type: 'command',
    tool: 'images',
    scope,
    provider: {
      providerId: provider.providerId,
      providerInstanceId: provider.providerInstanceId,
      providerVersion: provider.providerVersion,
    },
    requestId: input.requestId,
    captureId: input.captureId,
    issuedAtUnixMs,
    expiresAtUnixMs,
    command: { operation },
  };
}

export function matchesImageCancellation(value: unknown, active: ImageCaptureCommand): boolean {
  const input = object(value);
  const scope = object(input?.scope);
  const provider = object(input?.provider);
  return (
    input?.diagnosticsVersion === 1 &&
    input.type === 'cancel' &&
    input.tool === 'images' &&
    input.requestId === active.requestId &&
    input.captureId === active.captureId &&
    input.operation === active.command.operation &&
    !!scope &&
    !!provider &&
    Object.keys(active.scope).every((key) => Reflect.get(active.scope, key) === scope[key]) &&
    Object.keys(active.provider).every((key) => Reflect.get(active.provider, key) === provider[key])
  );
}
