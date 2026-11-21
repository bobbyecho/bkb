import { Button } from './ui/Button';
import { ActionGroup, PanelSection } from './ui/Layout';
import { useState } from 'react';
import type { AgentSnapshot, Project } from '@bkb/protocol';

type ConnectionAction = (operation: () => Promise<AgentSnapshot | null>) => Promise<void>;

export function SdkSection({
  project,
  snapshot,
  report,
}: {
  project: Project;
  snapshot: AgentSnapshot;
  report: (message: string) => void;
}): React.JSX.Element {
  const [copied, setCopied] = useState(false);
  const copySetup = async (): Promise<void> => {
    try {
      await window.bkb.copyText(
        JSON.stringify(
          {
            enabled: true,
            projectId: project.id,
            connection: { endpoint: snapshot.endpoint, token: project.token },
            app: { id: 'replace.with.your.application.id', name: project.name },
          },
          null,
          2,
        ),
      );
      setCopied(true);
    } catch (error) {
      report(error instanceof Error ? error.message : 'Could not copy setup.');
    }
  };
  return (
    <PanelSection>
      <h2>Custom logging SDK</h2>
      <p className="code">import {'{ createLogger }'} from '@bkb/sdk';</p>
      <p>Install the local SDK package and initialize createLogger with your project setup.</p>
      <p>
        Pairing credentials stay in local storage. Device binding is separate from the SDK
        connection.
      </p>
      <ActionGroup>
        <code>{snapshot.endpoint}</code>
        <Button
          onClick={() => {
            void copySetup();
          }}
        >
          {copied ? 'Setup copied' : 'Copy SDK setup'}
        </Button>
      </ActionGroup>
      <p>
        Save the copied configuration in a development-only local file and call createLogger with
        enabled guarded by __DEV__. Send a channel log and look for it in Console.
      </p>
      <p>
        Optional Images uses @bkb/sdk/images/babel and @bkb/sdk/images/automatic for application
        JSX, with explicit wrappers for unsupported dynamic/dependency paths.
      </p>
      <p className="muted">
        Local setup uses loopback; Android can use adb reverse. For a physical device on a trusted
        network, create a separate temporary LAN setup below.
      </p>
    </PanelSection>
  );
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
