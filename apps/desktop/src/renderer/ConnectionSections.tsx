import { Button } from './ui/Button';
import { PanelSection } from './ui/Layout';
import { useState } from 'react';
import { PLACEHOLDER_APP_ID, buildBkbConfig } from '@bkb/protocol';
import type { AgentSnapshot, Project } from '@bkb/protocol';

type ConnectionAction = (operation: () => Promise<AgentSnapshot | null>) => Promise<void>;

// Copies the development pairing file for this project. The app ID is a placeholder
// until project detection writes it (BKB-103).
export function useCopySdkSetup(
  project: Project,
  snapshot: AgentSnapshot,
  report: (message: string) => void,
): { copied: boolean; copy: () => void } {
  const [copied, setCopied] = useState(false);
  const copy = (): void => {
    const setup = buildBkbConfig({
      projectId: project.id,
      token: project.token,
      appId: PLACEHOLDER_APP_ID,
      appName: project.name,
      endpoint: snapshot.endpoint,
    });
    window.bkb
      .copyText(JSON.stringify(setup, null, 2))
      .then(() => setCopied(true))
      .catch((error: unknown) =>
        report(error instanceof Error ? error.message : 'Could not copy setup.'),
      );
  };
  return { copied, copy };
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
