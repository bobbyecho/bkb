import type { ImageSession } from '@bkb/protocol/images-workbench';
import { runtimeCapabilityNames, runtimeIdentitySchema } from '@bkb/protocol';
import type { Target, RuntimeIdentity, RegistryCapability } from '@bkb/protocol';
import type { StorageSession } from '@bkb/protocol/storage-workbench';
export interface CapabilitySources {
  images: ImageSession[];
  storage: StorageSession[];
  reloadable: boolean;
  bound: boolean;
  assetRegistration: boolean;
}
const notImplemented = new Set(['inspector']);
function initialCapability(
  target: Target,
  name: (typeof runtimeCapabilityNames)[number],
): RegistryCapability {
  if (target.status !== 'connected')
    return {
      status: 'unavailable',
      cause: 'disconnected',
      reason: 'This connection is disconnected. Select a current runtime.',
    };
  if (target.kind === 'bundler' && name !== 'console')
    return {
      status: 'unavailable',
      cause: 'not-registered',
      reason: 'Build output is not an application runtime.',
    };
  const reported = target.capabilities?.[name];
  if (reported)
    return {
      ...reported,
      cause:
        reported.status === 'available'
          ? 'ready'
          : reported.status === 'limited'
            ? 'partial'
            : notImplemented.has(name)
              ? 'not-implemented'
              : 'not-registered',
    };
  if (name === 'console' && target.source === 'metro')
    return {
      status: 'limited',
      cause: 'partial',
      reason: 'Attached CDP Runtime console events only; coverage depends on the engine.',
    };
  return {
    status: 'unavailable',
    cause: notImplemented.has(name) ? 'not-implemented' : 'not-negotiated',
    reason: notImplemented.has(name)
      ? 'This tool has no product collector in this build.'
      : 'No capability was negotiated for this connection.',
  };
}
export function registryCapabilities(
  target: Target,
  sources: CapabilitySources,
): RuntimeIdentity['capabilities'] {
  const reports = runtimeIdentitySchema.shape.capabilities.parse(
    Object.fromEntries(
      runtimeCapabilityNames.map((name) => [name, initialCapability(target, name)]),
    ),
  );
  if (target.status !== 'connected' || target.kind === 'bundler') return reports;
  if (target.source === 'sdk') {
    reports.images = imageCapability(target, sources.images);
    reports.storage = storageCapability(target, sources.storage);
    if (!sources.assetRegistration)
      reports.assetRegistration = {
        status: 'unavailable',
        cause: 'not-registered',
        reason: 'No current optional runtime asset registry is registered.',
      };
    if (!sources.reloadable)
      reports.refresh = {
        status: 'unavailable',
        cause: 'not-registered',
        reason:
          target.capabilities?.refresh?.reason ?? 'Register a development SDK reload callback.',
      };
  }
  if (!sources.bound) {
    reports.nativeLogs = {
      status: 'unavailable',
      cause: 'unbound',
      reason: 'Verify this runtime against one connected native device and process.',
    };
    if (reports.nativeBinding.status === 'available')
      reports.nativeBinding = {
        status: 'limited',
        cause: 'unbound',
        reason: 'The native binding is no longer current. Verify again.',
      };
  }
  for (const report of Object.values(reports)) report.reason = report.reason.slice(0, 512);
  return reports;
}

function imageCapability(target: Target, sessions: ImageSession[]): RegistryCapability {
  const images = sessions.filter(
    (session) =>
      session.scope.targetId === target.id &&
      session.scope.runtimeInstanceId === target.runtimeInstanceId,
  );
  const usable = images.filter((session) => !['disconnected', 'error'].includes(session.status));
  return usable.length
    ? {
        status: 'limited',
        cause: 'partial',
        reason:
          'Registered Images providers: ' +
          usable.map((session) => session.provider.providerId).join(', ') +
          '. Transformed JSX or explicit wrappers only.',
      }
    : {
        status: 'unavailable',
        cause: images.some((session) => session.status === 'error') ? 'error' : 'not-registered',
        reason: 'No current usable Images provider. Install or reconnect the optional integration.',
      };
}
function storageCapability(target: Target, sessions: StorageSession[]): RegistryCapability {
  const storage = sessions.filter(
    (session) =>
      session.scope.targetId === target.id &&
      session.scope.runtimeInstanceId === target.runtimeInstanceId &&
      session.status === 'connected',
  );
  return storage.length
    ? {
        status: 'limited',
        cause: 'partial',
        reason:
          'Read-only provider namespaces: ' +
          storage.map((session) => session.provider.namespace).join(', ') +
          '. Values are best effort.',
      }
    : {
        status: 'unavailable',
        cause: 'not-registered',
        reason: 'No current read-only Storage provider is registered.',
      };
}
