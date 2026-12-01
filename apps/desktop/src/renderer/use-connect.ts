import { useState } from 'react';
import type { AgentSnapshot } from '@bkb/protocol';
import type { useSelection } from './use-selection';
import { appBuild } from './launch-target';
import { deviceState, launchDevice } from './device-state';
import { deviceReason } from './device-problem';
import { operationError } from './use-agent';

// Connect runs the project's Metro with a cleared cache and launches its development build on the selected
// device (or the only connected one) pointed at that Metro. The state is shared by the
// header button and the device panel's progress card.
export function useConnect(
  snapshot: AgentSnapshot | undefined,
  selection: ReturnType<typeof useSelection>,
  run: (operation: () => Promise<AgentSnapshot | null>) => Promise<void>,
) {
  const [connecting, setConnecting] = useState(false);
  const [failure, setFailure] = useState('');
  const device = snapshot && launchDevice(snapshot, selection.deviceId);
  const building =
    !!snapshot && appBuild(snapshot, selection.project?.workspaceId)?.status === 'building';
  const problem = snapshot && deviceReason(deviceState(snapshot, selection.deviceId));
  const reason = !selection.project
    ? 'Add a project first.'
    : !device
      ? (problem ?? 'Select a device in the header.')
      : building
        ? 'Building the app. Its output is in Console.'
        : `Start Metro and open the app on ${device.name}.`;
  const begin = (action: (projectId: string, deviceId: string) => Promise<AgentSnapshot>): void => {
    const project = selection.project;
    if (!project || !device) return;
    setConnecting(true);
    setFailure('');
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
  // Build and install with a cleared Metro cache and prepared native folders, after a native
  // library was added.
  const rebuild = (): void =>
    begin((project, target) => window.bkb.buildApp(project, target, true));
  // Runs the project's preflight steps now, without building or restarting Metro.
  const preflight = (): void => {
    const project = selection.project;
    if (!project) return;
    setConnecting(true);
    setFailure('');
    let failed = '';
    void run(async () => {
      try {
        return await window.bkb.runPreflight(project.workspaceId);
      } catch (error) {
        failed = operationError(error);
        throw error;
      }
    }).finally(() => {
      setFailure(failed);
      setConnecting(false);
    });
  };
  return {
    connecting,
    failure,
    building,
    device,
    reason,
    start,
    reset,
    rebuild,
    preflight,
    hasPreflight: !!snapshot?.pairingFiles?.find(
      (state) => state.workspaceId === selection.project?.workspaceId,
    )?.preflight?.length,
    disabled: connecting || building || !selection.project || !device,
  };
}

export type Connect = ReturnType<typeof useConnect>;
