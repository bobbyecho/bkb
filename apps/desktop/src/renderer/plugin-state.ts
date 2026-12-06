import type { AgentSnapshot, MetroProcessState } from '@bkb/protocol';

// What the sidebar shows for a BKB plugin: on, not set up, or unknown without an app.
export type PluginState = 'active' | 'setup' | 'unknown';

// Decided only by what the running apps report (their negotiated capabilities). No file is
// read: a plugin listed in a config but not loaded by the app reads as "setup", and one that
// is installed while no app runs reads as "unknown".
export function pluginState(
  snapshot: AgentSnapshot,
  workspaceId: string,
  capability: 'reRenders' | 'stateStores' | 'queryCache' | 'sqlite',
): PluginState {
  const live = snapshot.targets.filter(
    (target) =>
      target.workspaceId === workspaceId &&
      target.source === 'sdk' &&
      target.kind !== 'bundler' &&
      target.status === 'connected',
  );
  if (!live.length) return 'unknown';
  const reported = live.some((target) => {
    const status = target.capabilities?.[capability]?.status;
    return status !== undefined && status !== 'unavailable';
  });
  return reported ? 'active' : 'setup';
}

// What the last set-up step says while it waits: Metro's own state first (it is what the
// developer just changed), then whether an app is connected at all.
export function setupWaitText(state: PluginState, metro: MetroProcessState | undefined): string {
  if (metro?.status === 'starting') return 'Metro is restarting…';
  if (metro?.status === 'error') return metro.message ?? 'Metro stopped with an error.';
  if (metro?.status === 'running') return 'Metro is ready. Reload the app.';
  return state === 'unknown' ? 'No app connected' : 'Waiting for the app…';
}
