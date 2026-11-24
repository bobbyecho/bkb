import { useEffect, useRef } from 'react';
import type { AgentSnapshot } from '@bkb/protocol';

interface NativeLogsInput {
  enabled: boolean;
  snapshot: AgentSnapshot;
  workspaceId: string;
  targetId: string;
  deviceId: string;
  run: (operation: () => Promise<AgentSnapshot | null>) => Promise<void>;
}

// Native logs start by themselves when the Native Logs view opens for a connected app and
// device: one verification attempt per app/device pair, so a failure does not retry in a loop.
// Returns the sentence the empty list shows while nothing has arrived.
export function useNativeLogs({
  enabled,
  snapshot,
  workspaceId,
  targetId,
  deviceId,
  run,
}: NativeLogsInput): string {
  const target = snapshot.targets.find(
    (candidate) => candidate.id === targetId && candidate.workspaceId === workspaceId,
  );
  const device = snapshot.devices.find((candidate) => candidate.id === deviceId);
  const session = snapshot.nativeLogs?.find(
    (candidate) => candidate.targetId === targetId && candidate.workspaceId === workspaceId,
  );
  const capability = target?.capabilities?.nativeBinding;
  const available =
    enabled &&
    !!workspaceId &&
    target?.source === 'sdk' &&
    target.status === 'connected' &&
    device?.status === 'connected' &&
    !!capability &&
    capability.status !== 'unavailable';
  const attempted = useRef('');
  const key = `${workspaceId}:${targetId}:${deviceId}`;
  const idle = !session || session.status === 'idle';
  useEffect(() => {
    if (!available || !idle || attempted.current === key) return;
    attempted.current = key;
    void run(() =>
      window.bkb.nativeAction({ operation: 'start', workspaceId, targetId, deviceId }),
    );
  }, [available, idle, key]);
  if (session?.reason) return session.reason;
  if (!target || !device) return 'Connect an app on a device to see its native logs.';
  if (!available) return capability?.reason ?? 'Update the SDK to enable native logs.';
  return session?.status === 'active'
    ? "Waiting for output from the app's process."
    : 'Starting native logs…';
}
