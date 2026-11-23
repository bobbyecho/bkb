import { CONSOLE_CAPTURE_CHANNEL, isForwardedClientLog, matchesEventScope } from '@bkb/protocol';
import {
  resolveRuntime,
  resolveSelectedProject,
  rememberWorkspaceContext,
  runtimeCandidates,
  runtimeDevice,
} from './workspace-context';
import type { WorkspaceContext } from './workspace-context';
import { usePresentation } from './use-presentation';
import { useMemo, useEffect, useRef } from 'react';
import type { AgentSnapshot, LogEvent, Target } from '@bkb/protocol';

export function useSelection(snapshot: AgentSnapshot | undefined) {
  const { preferences, update, error } = usePresentation();
  const workspaceId = preferences.workspaceId;
  const project = resolveSelectedProject(snapshot?.projects ?? [], workspaceId);
  // A removed project leaves the selection so a remaining project can be chosen.
  const removed =
    !!snapshot &&
    !!workspaceId &&
    !snapshot.projects.some((entry) => entry.workspaceId === workspaceId);
  useEffect(() => {
    if (removed && !error) update((previous) => ({ ...previous, workspaceId: '' }));
  }, [removed, error]);
  useEffect(() => {
    if (project && !workspaceId && !error)
      update((previous) => ({ ...previous, workspaceId: project.workspaceId }));
  }, [project?.workspaceId, workspaceId, error]);
  const owner = project?.workspaceId ?? workspaceId;
  const stored = preferences.contexts.find((entry) => entry.workspaceId === owner) ?? {
    deviceId: 'all',
    targetId: 'all',
    metroEndpoint: 'all',
  };
  // "unbound" was a device choice in earlier versions; it now means no device selected.
  const deviceId = stored.deviceId === 'unbound' ? 'all' : stored.deviceId;
  const metroPort = snapshot?.pairingFiles?.find((state) => state.workspaceId === owner)?.metroPort;
  const { metroEndpoint, metroTarget } = metroScope(project?.metroEndpoints ?? [], metroPort);
  const targets = snapshot?.targets ?? [];
  const runtimes = runtimeCandidates(targets, owner, deviceId, metroEndpoint);
  const targetId = useResolvedRuntime(targets, runtimes, owner, stored.targetId);
  const updateContext = (next: Partial<WorkspaceContext>): void =>
    update((previous) => ({
      ...previous,
      contexts: rememberWorkspaceContext(previous.contexts, owner, {
        deviceId,
        targetId: stored.targetId,
        metroEndpoint: stored.metroEndpoint,
        ...next,
      }),
    }));
  const onlyDevice = singleConnectedDevice(snapshot);
  useEffect(() => {
    if (owner && deviceId === 'all' && onlyDevice && !error)
      updateContext({ deviceId: onlyDevice, targetId: 'all' });
  }, [owner, deviceId, onlyDevice, error]);
  const events = useMemo(
    () =>
      scopedEvents(
        snapshot,
        project?.workspaceId ?? '',
        { deviceId, targetId, metroEndpoint },
        runtimes,
      ),
    [snapshot, project, deviceId, targetId, metroEndpoint, runtimes],
  );
  return {
    project,
    workspaceId: project?.workspaceId ?? workspaceId,
    events,
    deviceId,
    targetId,
    runtimes,
    metroEndpoint,
    metroTarget,
    selectProject: (id: string): void => {
      update((previous) => ({ ...previous, workspaceId: id }));
    },
    selectDevice: (id: string): void => {
      updateContext({ deviceId: id, targetId: 'all' });
    },
    selectTarget: (targetId: string): void => updateContext({ targetId }),
  };
}

// With exactly one connected device there is nothing to choose: it is selected for you.
function singleConnectedDevice(snapshot: AgentSnapshot | undefined): string | undefined {
  const connected = snapshot?.devices.filter((device) => device.status === 'connected') ?? [];
  return connected.length === 1 ? connected[0]?.id : undefined;
}

// An app BKB followed automatically is not a saved choice. When it disconnects and no app
// is live, it stays shown so its retained history can still be read.
function useResolvedRuntime(
  targets: Target[],
  runtimes: Target[],
  owner: string,
  storedTargetId: string,
): string {
  const followed = useRef(new Map<string, string>());
  const remembered = followed.current.get(owner);
  const base =
    storedTargetId === 'all' && !runtimes.length && remembered ? remembered : storedTargetId;
  const targetId = resolveRuntime(targets, runtimes, base);
  useEffect(() => {
    if (owner && targetId !== 'all') followed.current.set(owner, targetId);
  }, [owner, targetId]);
  return targetId;
}

// There is no Metro selector: logs are not filtered by Metro, and Assets/Refresh use the
// project's own Metro (the port in its pairing file) or else its first registered endpoint.
function metroScope(
  endpoints: string[],
  port: number | undefined,
): { metroEndpoint: string; metroTarget: string } {
  const own = `http://127.0.0.1:${port}`;
  return {
    metroEndpoint: 'all',
    metroTarget: endpoints.includes(own) ? own : (endpoints[0] ?? 'all'),
  };
}

// Console events for the header selection. Events without a device ID (sent before binding,
// or from a runtime that never reported one) belong to the device when their runtime is
// offered for it; Metro output is combined with the selected runtime's logs.
function scopedEvents(
  snapshot: AgentSnapshot | undefined,
  workspaceId: string,
  scope: { deviceId: string; targetId: string; metroEndpoint: string },
  runtimes: Target[],
): LogEvent[] {
  const targets = snapshot?.targets ?? [];
  const events = snapshot?.events ?? [];
  // With the SDK capturing console calls, Metro's copies of them would show twice.
  const sdkConsole = events.some(
    (event) =>
      event.workspaceId === workspaceId &&
      event.source === 'sdk' &&
      event.channel === CONSOLE_CAPTURE_CHANNEL,
  );
  return events.filter((event) => {
    if (sdkConsole && event.source === 'metro' && isForwardedClientLog(event.name)) return false;
    const attributed =
      !event.deviceId &&
      targets.some(
        (target) =>
          target.id === event.targetId &&
          (runtimeDevice(target) === scope.deviceId || runtimes.includes(target)),
      );
    return matchesEventScope(event, {
      workspaceId,
      targetId: event.source === 'metro' ? 'all' : scope.targetId,
      deviceId: attributed ? 'all' : scope.deviceId,
      metroEndpoint: scope.metroEndpoint,
      layer: event.source === 'native' ? 'native' : 'console',
    });
  });
}
