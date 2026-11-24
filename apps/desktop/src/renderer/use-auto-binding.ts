import { useEffect, useRef, useState } from 'react';
import type { AgentSnapshot } from '@bkb/protocol';
import { bindingCandidate } from './binding-candidate';

const MAX_ATTEMPTS = 3;
const RETRY_MS = 4000;

// Verifies the selected app process once per runtime and device, so Native Logs and the
// device preview work after Connect without a manual step. The app is often still starting
// or reloading right after Connect, so a failed attempt is retried quietly a few times and
// never raised as an error; the device panel menu offers a manual verification.
export function useAutoBinding(
  snapshot: AgentSnapshot | undefined,
  workspaceId: string,
  targetId: string,
  deviceId: string,
  run: (operation: () => Promise<AgentSnapshot | null>) => Promise<void>,
): void {
  const attempts = useRef(new Map<string, number>());
  const running = useRef(new Set<string>());
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!snapshot) return;
    const action = bindingCandidate(snapshot, workspaceId, targetId, deviceId);
    if (!action) return;
    const runtime = snapshot.targets.find((entry) => entry.id === targetId)?.runtimeInstanceId;
    const key = `${runtime}|${deviceId}`;
    if (running.current.has(key) || (attempts.current.get(key) ?? 0) >= MAX_ATTEMPTS) return;
    running.current.add(key);
    attempts.current.set(key, (attempts.current.get(key) ?? 0) + 1);
    let failed = false;
    void run(async () => {
      try {
        return await window.bkb.nativeAction(action);
      } catch {
        failed = true;
        return null;
      }
    }).finally(() => {
      running.current.delete(key);
      if (failed) setTimeout(() => setRetry((count) => count + 1), RETRY_MS);
    });
  }, [snapshot, workspaceId, targetId, deviceId, run, retry]);
}
