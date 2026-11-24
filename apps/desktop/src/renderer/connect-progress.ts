import { useEffect, useState } from 'react';
import type { AgentSnapshot } from '@bkb/protocol';
import { appBuild } from './launch-target';
import { connectSteps } from './connect-steps';
import type { ConnectStep } from './connect-steps';

export type ConnectPhase =
  | { kind: 'idle' }
  | { kind: 'running'; since: number }
  | { kind: 'success' }
  | { kind: 'failed'; message: string };

const SUCCESS_MS = 1200;
const CONNECT_TIMEOUT_MS = 60_000;

// Idle → running while Connect or a build works → success once the app is bound (the card
// lingers briefly) or failed with a reason. After the launch finishes, the app has a minute
// to connect before that counts as a failure.
export function useConnectPhase(input: {
  working: boolean;
  bound: boolean;
  failure: string;
}): [ConnectPhase, () => void] {
  const { working, bound, failure } = input;
  const [phase, setPhase] = useState<ConnectPhase>({ kind: 'idle' });
  useEffect(() => {
    if (working)
      setPhase((now) => (now.kind === 'running' ? now : { kind: 'running', since: Date.now() }));
    else if (failure) setPhase({ kind: 'failed', message: failure });
    else if (bound) setPhase((now) => (now.kind === 'running' ? { kind: 'success' } : now));
  }, [working, bound, failure]);
  const kind = phase.kind;
  useEffect(() => {
    if (kind === 'success') {
      const timer = setTimeout(() => setPhase({ kind: 'idle' }), SUCCESS_MS);
      return () => clearTimeout(timer);
    }
    if (kind === 'running' && !working && !bound) {
      const timer = setTimeout(
        () => setPhase({ kind: 'failed', message: 'The app did not connect to BKB. See Console.' }),
        CONNECT_TIMEOUT_MS,
      );
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [kind, working, bound]);
  return [phase, () => setPhase({ kind: 'idle' })];
}

export interface ConnectView {
  phase: ConnectPhase;
  dismiss: () => void;
  steps: ConnectStep[];
  // The latest build output line, while building.
  detail: string;
}

export function useConnectView(input: {
  snapshot: AgentSnapshot;
  workspaceId: string;
  device: { id: string; name: string } | undefined;
  connecting: boolean;
  bound: boolean;
  failure: string;
}): ConnectView {
  const { snapshot, workspaceId, device, connecting, bound } = input;
  const build = appBuild(snapshot, workspaceId);
  const forDevice = build?.deviceId === device?.id;
  const building = build?.status === 'building' && forDevice;
  const buildFailure =
    build?.status === 'failed' && forDevice ? (build.message ?? 'The build failed.') : '';
  const working = connecting || building;
  const [phase, dismiss] = useConnectPhase({
    working,
    bound,
    failure: input.failure || (working ? '' : buildFailure),
  });
  const [sawBuild, setSawBuild] = useState(false);
  useEffect(() => {
    if (building) setSawBuild(true);
    else if (phase.kind === 'idle') setSawBuild(false);
  }, [building, phase.kind]);
  const metro = snapshot.metroProcesses?.find((entry) => entry.workspaceId === workspaceId);
  const steps = connectSteps({
    metro: metro?.status === 'running' || metro?.status === 'external' ? 'ready' : 'starting',
    building,
    showBuild: sawBuild || building,
    awaitingApp: phase.kind === 'running' && !working,
    deviceName: device?.name ?? 'the device',
  });
  return { phase, dismiss, steps, detail: building ? (build?.message ?? '') : '' };
}
