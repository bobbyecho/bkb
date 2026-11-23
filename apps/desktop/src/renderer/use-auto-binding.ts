import { useEffect, useRef } from 'react';
import type { AgentSnapshot } from '@bkb/protocol';
import { bindingCandidate } from './binding-candidate';

// Verifies the selected app process once per runtime and device, so Native Logs and the
// device preview work after Connect without a manual step. A failure is not retried here;
// the device panel menu offers a manual verification.
export function useAutoBinding(
  snapshot: AgentSnapshot | undefined,
  workspaceId: string,
  targetId: string,
  deviceId: string,
  run: (operation: () => Promise<AgentSnapshot | null>) => Promise<void>,
): void {
  const attempted = useRef(new Set<string>());
  useEffect(() => {
    if (!snapshot) return;
    const action = bindingCandidate(snapshot, workspaceId, targetId, deviceId);
    if (!action) return;
    const runtime = snapshot.targets.find((entry) => entry.id === targetId)?.runtimeInstanceId;
    const key = `${runtime}|${deviceId}`;
    if (attempted.current.has(key)) return;
    attempted.current.add(key);
    void run(() => window.bkb.nativeAction(action));
  }, [snapshot, workspaceId, targetId, deviceId, run]);
}
