import { useState } from 'react';
import type { AgentSnapshot } from '@bkb/protocol';
import type { useSelection } from './use-selection';
import { Button } from './ui/Button';
import { appBuild, launchDevice } from './launch-target';

// Connect runs the project's Metro and launches its development build on the selected
// device (or the only connected one) pointed at that Metro.
export function ConnectButton({
  snapshot,
  selection,
  run,
  onConnected,
}: {
  snapshot: AgentSnapshot;
  selection: ReturnType<typeof useSelection>;
  run: (operation: () => Promise<AgentSnapshot | null>) => Promise<void>;
  onConnected: () => void;
}): React.JSX.Element {
  const [pending, setPending] = useState(false);
  const device = launchDevice(snapshot, selection.deviceId);
  const building = appBuild(snapshot, selection.project?.workspaceId)?.status === 'building';
  const reason = !selection.project
    ? 'Add a project first.'
    : !device
      ? 'Select a device in the header.'
      : building
        ? 'Building the app. Its output is in Console.'
        : `Start Metro and open the app on ${device.name}.`;
  return (
    <Button
      size="compact"
      variant="success"
      disabled={pending || building || !selection.project || !device}
      title={reason}
      onClick={() => {
        const project = selection.project;
        if (!project || !device) return;
        setPending(true);
        void run(async () => {
          const next = await window.bkb.launchApp(project.workspaceId, device.id);
          onConnected();
          return next;
        }).finally(() => setPending(false));
      }}
    >
      {building ? 'Building…' : pending ? 'Connecting…' : 'Connect'}
    </Button>
  );
}
