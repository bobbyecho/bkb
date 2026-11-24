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
  connecting,
  setConnecting,
  onConnected,
}: {
  snapshot: AgentSnapshot;
  selection: ReturnType<typeof useSelection>;
  run: (operation: () => Promise<AgentSnapshot | null>) => Promise<void>;
  connecting: boolean;
  setConnecting: (connecting: boolean) => void;
  onConnected: () => void;
}): React.JSX.Element {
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
      disabled={connecting || building || !selection.project || !device}
      title={reason}
      onClick={() => {
        const project = selection.project;
        if (!project || !device) return;
        setConnecting(true);
        onConnected();
        void run(() => window.bkb.launchApp(project.workspaceId, device.id)).finally(() =>
          setConnecting(false),
        );
      }}
    >
      {building ? 'Building…' : connecting ? 'Connecting…' : 'Connect'}
    </Button>
  );
}
