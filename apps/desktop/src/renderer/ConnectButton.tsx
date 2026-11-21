import { useState } from 'react';
import type { AgentSnapshot } from '@bkb/protocol';
import type { useSelection } from './use-selection';
import { Button } from './ui/Button';

// Connect runs the project's Metro and launches its development build on the selected
// device (or the only connected one) pointed at that Metro.
export function ConnectButton({
  snapshot,
  selection,
  run,
}: {
  snapshot: AgentSnapshot;
  selection: ReturnType<typeof useSelection>;
  run: (operation: () => Promise<AgentSnapshot | null>) => Promise<void>;
}): React.JSX.Element {
  const [pending, setPending] = useState(false);
  const connected = snapshot.devices.filter((device) => device.status === 'connected');
  const deviceId = selection.deviceId.includes(':')
    ? selection.deviceId
    : connected.length === 1
      ? (connected[0]?.id ?? '')
      : '';
  const reason = !selection.project
    ? 'Add a project first.'
    : !deviceId
      ? 'Select a device in the header.'
      : `Start Metro and open the app on ${snapshot.devices.find((device) => device.id === deviceId)?.name ?? deviceId}.`;
  return (
    <Button
      size="compact"
      variant="success"
      disabled={pending || !selection.project || !deviceId}
      title={reason}
      onClick={() => {
        const project = selection.project;
        if (!project || !deviceId) return;
        setPending(true);
        void run(() => window.bkb.launchApp(project.workspaceId, deviceId)).finally(() =>
          setPending(false),
        );
      }}
    >
      {pending ? 'Connecting…' : 'Connect'}
    </Button>
  );
}
