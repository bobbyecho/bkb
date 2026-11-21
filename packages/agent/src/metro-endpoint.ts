import type { Project } from '@bkb/protocol';

const loopbackHosts = new Set(['localhost', '127.0.0.1', '[::1]']);

export function normalizeMetroEndpoint(address: string): string {
  const endpoint = new URL(address);
  if (
    !['http:', 'https:'].includes(endpoint.protocol) ||
    endpoint.username ||
    endpoint.password ||
    endpoint.pathname !== '/' ||
    endpoint.search ||
    endpoint.hash
  )
    throw new Error(
      'Use a Metro HTTP or HTTPS origin without credentials, a path, query, or fragment.',
    );
  if (!loopbackHosts.has(endpoint.hostname))
    throw new Error(
      'Metro attachment currently requires a loopback endpoint. LAN pairing is not enabled.',
    );
  return endpoint.origin;
}

export function metroEndpointKey(address: string): string {
  const endpoint = new URL(normalizeMetroEndpoint(address));
  endpoint.hostname = '127.0.0.1';
  return endpoint.origin;
}

export interface MetroRuntimeDescription {
  id: string;
  title?: string | undefined;
  description?: string | undefined;
  webSocketDebuggerUrl?: string | undefined;
}

function debuggerPage(target: MetroRuntimeDescription): URLSearchParams | undefined {
  try {
    return target.webSocketDebuggerUrl
      ? new URL(target.webSocketDebuggerUrl).searchParams
      : undefined;
  } catch {
    return undefined;
  }
}

export function selectMetroDebuggerTargets(
  targets: MetroRuntimeDescription[],
): MetroRuntimeDescription[] {
  const reloadableDevices = new Set(
    targets.flatMap((target) => {
      const page = debuggerPage(target);
      const device = page?.get('device');
      return device && page?.get('page') === '-1' ? [device] : [];
    }),
  );
  return targets.filter((target) => {
    const page = debuggerPage(target);
    const device = page?.get('device');
    return !device || !reloadableDevices.has(device) || page?.get('page') === '-1';
  });
}

export function resolveMetroDebuggerUrl(address: string, endpoint: URL): URL | undefined {
  const debuggerUrl = new URL(address, endpoint);
  if (
    !['ws:', 'wss:'].includes(debuggerUrl.protocol) ||
    debuggerUrl.username ||
    debuggerUrl.password ||
    debuggerUrl.port !== endpoint.port
  )
    return undefined;
  if (debuggerUrl.hostname !== endpoint.hostname) {
    if (!loopbackHosts.has(debuggerUrl.hostname) || !loopbackHosts.has(endpoint.hostname))
      return undefined;
    debuggerUrl.hostname = endpoint.hostname;
  }
  return debuggerUrl;
}

export function assertMetroOwnership(
  projects: Iterable<Project>,
  workspaceId: string,
  endpoint: string,
): void {
  for (const project of projects) {
    if (project.workspaceId === workspaceId) continue;
    if (
      project.metroEndpoints.some((saved) => metroEndpointKey(saved) === metroEndpointKey(endpoint))
    )
      throw new Error(
        'This Metro endpoint belongs to another workspace. Forget it there before assigning it here.',
      );
  }
}
