import { useState } from 'react';
import type { AgentSnapshot, NativeAction } from '@bkb/protocol';
import { Button } from './ui/Button';
import { InfoPopover } from './ui/InfoPopover';
import { PanelSection, ActionGroup } from './ui/Layout';
export function NativeControls({
  snapshot,
  workspaceId,
  targetId,
  deviceId,
  run,
  bindingOnly = false,
}: {
  snapshot: AgentSnapshot;
  workspaceId: string;
  targetId: string;
  deviceId: string;
  run: (operation: () => Promise<AgentSnapshot | null>) => Promise<void>;
  bindingOnly?: boolean;
}): React.JSX.Element {
  const [pending, setPending] = useState(false);
  const target = snapshot.targets.find(
    (target) => target.id === targetId && target.workspaceId === workspaceId,
  );
  const device = snapshot.devices.find((device) => device.id === deviceId);
  const session = snapshot.nativeLogs?.find(
    (session) => session.targetId === targetId && session.workspaceId === workspaceId,
  );
  const capable =
    !!target?.capabilities?.nativeBinding &&
    target.capabilities.nativeBinding.status !== 'unavailable' &&
    target?.source === 'sdk';
  const available =
    !!workspaceId && target?.status === 'connected' && device?.status === 'connected' && capable;
  const action = async (operation: NativeAction['operation']): Promise<void> => {
    setPending(true);
    try {
      await run(() => window.bkb.nativeAction({ operation, workspaceId, targetId, deviceId }));
    } finally {
      setPending(false);
    }
  };
  return (
    <PanelSection>
      {bindingOnly && <h2>Device and process binding</h2>}
      <NativeActions
        available={available}
        pending={pending}
        bindingOnly={bindingOnly}
        status={session?.status ?? 'idle'}
        bound={!!target?.binding}
        action={action}
        refresh={() => {
          void run(() => window.bkb.refreshDevices());
        }}
      />
      <p role="status">
        {session?.reason ??
          (!target || !device
            ? 'Select a device and app in the header.'
            : (target.capabilities?.nativeBinding?.reason ??
              'Update the SDK to enable native process verification.'))}
      </p>
      {target?.binding && (
        <p>
          {deviceName(snapshot, target.binding.deviceId)} ·{' '}
          {target.binding.platform === 'android' ? 'Android Logcat' : 'Simulator Unified Logging'} ·
          PID {target.binding.pid}
        </p>
      )}
      {!!session?.droppedLines && (
        <p role="status">
          {session.droppedLines} native lines were skipped by parsing or buffer limits.
        </p>
      )}
    </PanelSection>
  );
}

interface NativeActionsProps {
  available: boolean;
  pending: boolean;
  bindingOnly: boolean;
  status: string;
  bound: boolean;
  action: (operation: NativeAction['operation']) => Promise<void>;
  refresh: () => void;
}
function NativeActions({
  available,
  pending,
  bindingOnly,
  status,
  bound,
  action,
  refresh,
}: NativeActionsProps): React.JSX.Element {
  const capturing = !bindingOnly && (status === 'active' || status === 'verifying');
  return (
    <ActionGroup>
      {capturing ? (
        <Button
          variant="danger"
          onClick={() => {
            void action('stop');
          }}
        >
          Stop native logs
        </Button>
      ) : (
        <Button
          variant="success"
          disabled={!available || pending}
          onClick={() => {
            void action(bindingOnly ? 'verify' : 'start');
          }}
        >
          {pending
            ? 'Verifying…'
            : bindingOnly
              ? 'Verify device binding'
              : 'Verify and start native logs'}
        </Button>
      )}
      {bound && (
        <Button
          variant="danger"
          disabled={pending}
          onClick={() => {
            void action('unbind');
          }}
        >
          Unbind device
        </Button>
      )}
      {!bindingOnly && <Button onClick={refresh}>Refresh devices</Button>}
      <InfoPopover title="About device binding" label="About">
        <p>
          A one-time SDK challenge verifies the selected app process. Restarting, disconnecting or
          replacing the process requires verification again. Physical iOS devices are not supported.
        </p>
      </InfoPopover>
    </ActionGroup>
  );
}

function deviceName(snapshot: AgentSnapshot, deviceId: string): string {
  return snapshot.devices.find((device) => device.id === deviceId)?.name ?? deviceId;
}
