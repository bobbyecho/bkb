import type { AgentSnapshot } from '@bkb/protocol';
import type { CapturePause } from './use-capture-pause';

interface NativeLogsInput {
  enabled: boolean;
  snapshot: AgentSnapshot;
  workspaceId: string;
  targetId: string;
  deviceId: string;
  run: (operation: () => Promise<AgentSnapshot | null>) => Promise<void>;
}

// Native logs are verbose (a line almost every second), so they start paused: the Play button
// starts the capture and Pause stops it, which is what keeps memory use down.
// `note` is the sentence the empty list shows while nothing has arrived.
export function useNativeLogs({
  enabled,
  snapshot,
  workspaceId,
  targetId,
  deviceId,
  run,
}: NativeLogsInput): { note: string; pause: CapturePause & { disabled: boolean } } {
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
  const playing = session?.status === 'active';
  const pause = {
    paused: !playing,
    disabled: !available,
    toggle: () => {
      const operation = playing ? 'stop' : 'start';
      void run(() => window.bkb.nativeAction({ operation, workspaceId, targetId, deviceId }));
    },
  };
  return {
    note: nativeNote(playing, available, !!target && !!device, session?.reason, capability?.reason),
    pause,
  };
}

function nativeNote(
  playing: boolean,
  available: boolean,
  connected: boolean,
  sessionReason: string | undefined,
  capabilityReason: string | undefined,
): string {
  if (!connected) return 'Connect an app on a device to see its native logs.';
  if (!available) return capabilityReason ?? 'Update the SDK to enable native logs.';
  if (playing) return "Waiting for output from the app's process.";
  return (
    sessionReason ??
    "Native logs are paused because they are verbose. Press the play button to capture the app's process output."
  );
}
