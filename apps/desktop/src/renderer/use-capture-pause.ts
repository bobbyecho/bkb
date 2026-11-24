import type { AgentSnapshot, CaptureLayer } from '@bkb/protocol';

export interface CapturePause {
  paused: boolean;
  toggle: () => void;
}

// Console and Network capture pause in the agent, which then drops their incoming events.
export function useCapturePause(
  snapshot: AgentSnapshot,
  workspaceId: string,
  layer: CaptureLayer,
  run: (operation: () => Promise<AgentSnapshot | null>) => Promise<void>,
): CapturePause {
  const paused = !!snapshot.capturePaused?.some(
    (entry) => entry.workspaceId === workspaceId && entry.layer === layer,
  );
  return {
    paused,
    toggle: () => {
      if (workspaceId) void run(() => window.bkb.setCapturePaused(workspaceId, layer, !paused));
    },
  };
}
