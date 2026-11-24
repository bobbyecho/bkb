import { useRef } from 'react';
import type { AgentSnapshot } from '@bkb/protocol';
import { appBuild } from './launch-target';

export type StepState = 'done' | 'active' | 'pending';
export interface ConnectStep {
  label: string;
  state: StepState;
}

interface ProgressInput {
  metro: 'starting' | 'ready';
  building: boolean;
  showBuild: boolean;
  verifying: boolean;
  deviceName: string;
}

// The stages between pressing Connect and a verified app, in order. Metro, the optional build
// and the app launch each finish before the next one starts; verifying is the last stage.
export function connectSteps(input: ProgressInput): ConnectStep[] {
  const metroDone = input.metro === 'ready';
  const opening = metroDone && !input.building && !input.verifying;
  const steps: ConnectStep[] = [{ label: 'Start Metro', state: metroDone ? 'done' : 'active' }];
  if (input.showBuild)
    steps.push({
      label: 'Build and install the app',
      state: input.building ? 'active' : 'done',
    });
  steps.push(
    {
      label: `Open the app on ${input.deviceName}`,
      state: input.verifying ? 'done' : opening ? 'active' : 'pending',
    },
    { label: 'Connect the app to BKB', state: input.verifying ? 'active' : 'pending' },
  );
  return steps;
}

// The steps to show over the device while Connect is working, or undefined when idle.
export function useConnectProgress(
  snapshot: AgentSnapshot,
  workspaceId: string,
  device: { id: string; name: string } | undefined,
  connecting: boolean,
  verifying: boolean,
): ConnectStep[] | undefined {
  const sawBuild = useRef(false);
  const build = appBuild(snapshot, workspaceId);
  const building = build?.status === 'building' && build.deviceId === device?.id;
  if (building) sawBuild.current = true;
  const active = connecting || building || verifying;
  if (!active) {
    sawBuild.current = false;
    return undefined;
  }
  const metro = snapshot.metroProcesses?.find((entry) => entry.workspaceId === workspaceId);
  return connectSteps({
    metro: metro?.status === 'running' || metro?.status === 'external' ? 'ready' : 'starting',
    building,
    showBuild: sawBuild.current,
    verifying,
    deviceName: device?.name ?? 'the device',
  });
}
