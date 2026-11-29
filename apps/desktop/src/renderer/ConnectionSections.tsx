import { Button } from './ui/Button';
import { useCopyText } from './use-copy-text';
import { PanelSection } from './ui/Layout';
import { PLACEHOLDER_APP_ID, buildBkbConfig } from '@bkb/protocol';
import type { AgentSnapshot, Project } from '@bkb/protocol';

type ConnectionAction = (operation: () => Promise<AgentSnapshot | null>) => Promise<void>;

// Copies a bkb.config.json for this project. The application IDs are placeholders until
// they are set; the token stays in BKB, which hands it to the app when Metro builds it.
export function useCopySdkSetup(project: Project, snapshot: AgentSnapshot): () => void {
  const copyText = useCopyText();
  return (): void => {
    const setup = buildBkbConfig({
      projectId: project.id,
      name: project.name,
      android: { id: PLACEHOLDER_APP_ID },
      ios: { id: PLACEHOLDER_APP_ID },
      endpoint: snapshot.endpoint,
    });
    copyText(JSON.stringify(setup, null, 2), 'the SDK setup');
  };
}

export function DevicesSection({
  snapshot,
  run,
}: {
  snapshot: AgentSnapshot;
  run: ConnectionAction;
}): React.JSX.Element {
  return (
    <PanelSection>
      <h2>Available devices</h2>
      <p>Discovery is separate from verified application binding.</p>
      <Button
        onClick={() => {
          void run(() => window.bkb.refreshDevices());
        }}
      >
        Refresh devices
      </Button>
      {snapshot.devices.length ? (
        <ul className="device-list">
          {snapshot.devices.map((device) => (
            <li key={device.id}>
              <strong>{device.name}</strong>
              <code className="path">{device.id}</code>
              <span>
                {device.platform}, {device.kind}, {device.status}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p>No devices discovered yet.</p>
      )}
    </PanelSection>
  );
}
