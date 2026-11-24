import { useState } from 'react';
import type { AgentSnapshot } from '@bkb/protocol';
import type { useSelection } from './use-selection';
import { appBuild, launchDevice } from './launch-target';
import { operationError } from './use-agent';

// Connect runs the project's Metro and launches its development build on the selected
// device (or the only connected one) pointed at that Metro. The state is shared by the
// header button and the device panel's progress card.
export function useConnect(
  snapshot: AgentSnapshot | undefined,
  selection: ReturnType<typeof useSelection>,
  run: (operation: () => Promise<AgentSnapshot | null>) => Promise<void>,
  opened: () => void,
) {
  const [connecting, setConnecting] = useState(false);
  const [failure, setFailure] = useState('');
  const device = snapshot && launchDevice(snapshot, selection.deviceId);
  const building =
    !!snapshot && appBuild(snapshot, selection.project?.workspaceId)?.status === 'building';
  const reason = !selection.project
    ? 'Add a project first.'
    : !device
      ? 'Select a device in the header.'
      : building
        ? 'Building the app. Its output is in Console.'
        : `Start Metro and open the app on ${device.name}.`;
  const begin = (action: (projectId: string, deviceId: string) => Promise<AgentSnapshot>): void => {
    const project = selection.project;
    if (!project || !device) return;
    setConnecting(true);
    setFailure('');
    opened();
    let failed = '';
    void run(async () => {
      try {
        return await action(project.workspaceId, device.id);
      } catch (error) {
        failed = operationError(error);
        throw error;
      }
    }).finally(() => {
      setFailure(failed);
      setConnecting(false);
    });
  };
  const start = (): void => begin((project, target) => window.bkb.launchApp(project, target));
  // Metro restarts with a cleared cache, then the app opens again.
  const reset = (): void => begin((project, target) => window.bkb.resetMetro(project, target));
  return {
    connecting,
    failure,
    building,
    device,
    reason,
    start,
    reset,
    disabled: connecting || building || !selection.project || !device,
  };
}

export type Connect = ReturnType<typeof useConnect>;
