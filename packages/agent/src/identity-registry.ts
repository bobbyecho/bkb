import type { ImageSession } from '@bkb/protocol/images-workbench';
import { createHash } from 'node:crypto';
import {
  projectIdSchema,
  workspaceIdSchema,
  metroIdSchema,
  deviceIdSchema,
  runtimeIdSchema,
  applicationIdSchema,
  processGenerationIdSchema,
} from '@bkb/protocol';
import type {
  IdentityRegistry,
  Project,
  Target,
  Device,
  NativeSession,
  RuntimeIdentity,
} from '@bkb/protocol';
import type { StorageSession } from '@bkb/protocol/storage-workbench';
import { metroEndpointKey } from './metro-endpoint';
import { registryCapabilities } from './registry-capabilities';
export interface RegistrySources {
  projects: ReadonlyMap<string, Project>;
  targets: ReadonlyMap<string, Target>;
  devices: Device[];
  nativeLogs: NativeSession[];
  nativePeers: ReadonlyMap<string, { target: Target; project: Project }>;
  reloadPeers: ReadonlyMap<string, { target: Target; project: Project }>;
  images: ImageSession[];
  storage: StorageSession[];
  assetRegistrations: Target[];
}
function digest(parts: unknown[]): string {
  return createHash('sha256').update(JSON.stringify(parts)).digest('hex');
}
function metroIdentity(workspaceId: string, endpoint: string): IdentityRegistry['metros'][number] {
  return {
    metroId: metroIdSchema.parse(digest([workspaceId, metroEndpointKey(endpoint)])),
    workspaceId: workspaceIdSchema.parse(workspaceId),
    endpoint,
    evidence: 'configured-endpoint',
    serverInstanceId: null,
  };
}
function nativeIdentity(
  target: Target,
  project: Project,
  sources: RegistrySources,
): RuntimeIdentity['native'] {
  const binding = target.binding;
  const peer = sources.nativePeers.get(target.id);
  const device = sources.devices.find((device) => device.id === binding?.deviceId);
  const session = sources.nativeLogs.find(
    (session) =>
      session.targetId === target.id &&
      session.workspaceId === project.workspaceId &&
      session.runtimeInstanceId === target.runtimeInstanceId,
  );
  if (
    !binding ||
    target.status !== 'connected' ||
    peer?.target !== target ||
    peer.project !== project ||
    !device ||
    device.status !== 'connected' ||
    device.platform !== binding.platform ||
    binding.appId !== target.appId ||
    target.deviceId !== binding.deviceId ||
    !session ||
    !['active', 'idle'].includes(session.status) ||
    JSON.stringify(session.binding) !== JSON.stringify(binding)
  )
    return { status: 'unbound' };
  return {
    status: 'verified',
    processGenerationId: processGenerationIdSchema.parse(
      digest([binding.deviceId, binding.appId, binding.pid, binding.identity]),
    ),
    deviceId: deviceIdSchema.parse(binding.deviceId),
    binding: { ...binding },
  };
}
function runtimeIdentity(
  target: Target,
  project: Project,
  sources: RegistrySources,
): RuntimeIdentity {
  const native = nativeIdentity(target, project, sources);
  const endpoint = project.metroEndpoints.find(
    (endpoint) =>
      target.metroEndpoint && metroEndpointKey(endpoint) === metroEndpointKey(target.metroEndpoint),
  );
  const reloadPeer = sources.reloadPeers.get(target.id);
  return {
    connectionGeneration: target.connectionGeneration ?? null,
    runtimeId: runtimeIdSchema.parse(
      digest([project.workspaceId, target.id, target.runtimeInstanceId]),
    ),
    targetId: target.id,
    runtimeInstanceId: target.runtimeInstanceId,
    projectId: projectIdSchema.parse(project.id),
    workspaceId: workspaceIdSchema.parse(project.workspaceId),
    applicationId:
      !target.appId || target.kind === 'bundler'
        ? null
        : applicationIdSchema.parse(
            digest([project.workspaceId, target.id, target.runtimeInstanceId, target.appId]),
          ),
    declaredAppId: target.appId,
    source: target.source,
    kind: target.kind ?? 'runtime',
    status: target.status,
    capabilityVersion: target.capabilityVersion ?? null,
    metadata:
      target.runtimeMetadata &&
      Object.values(target.runtimeMetadata).some((value) => value !== undefined)
        ? { ...target.runtimeMetadata }
        : null,
    metro: endpoint
      ? { status: 'registered', metroId: metroIdentity(project.workspaceId, endpoint).metroId }
      : { status: 'unbound' },
    native,
    capabilities: registryCapabilities(target, {
      images: sources.images,
      storage: sources.storage,
      assetRegistration: sources.assetRegistrations.includes(target),
      bound: native.status === 'verified',
      reloadable: reloadPeer?.target === target && reloadPeer.project === project,
    }),
  };
}
export function buildIdentityRegistry(sources: RegistrySources): IdentityRegistry {
  const projects = [...sources.projects.values()];
  const runtimes = [...sources.targets.values()].flatMap((target) => {
    const project = sources.projects.get(target.workspaceId);
    return project && project.id === target.projectId
      ? [runtimeIdentity(target, project, sources)]
      : [];
  });
  return {
    version: 1,
    workspaces: projects.map((project) => ({
      workspaceId: workspaceIdSchema.parse(project.workspaceId),
      projectId: projectIdSchema.parse(project.id),
      root: project.root,
      capabilities: {
        assets: {
          status: project.metroEndpoints.length ? 'limited' : 'unavailable',
          cause: project.metroEndpoints.length ? 'partial' : 'not-registered',
          reason:
            'Assets uses the selected registered Metro graph and authorized files; connect the bundler and choose bundle settings.',
        },
        bundleAnalysis: {
          status: 'limited',
          cause: 'partial',
          reason:
            'Import validated workspace bundle/source-map artifacts or explicitly generate an owned build. Supported formats only.',
        },
      },
    })),
    metros: projects.flatMap((project) =>
      project.metroEndpoints.map((endpoint) => metroIdentity(project.workspaceId, endpoint)),
    ),
    devices: sources.devices.map((device) => ({
      deviceId: deviceIdSchema.parse(device.id),
      platform: device.platform,
      kind: device.kind,
      status: device.status,
    })),
    runtimes,
  };
}
