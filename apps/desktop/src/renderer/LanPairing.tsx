import { useState } from 'react';
import type { AgentSnapshot, Project } from '@bkb/protocol';
import { Button } from './ui/Button';
import { Field, SelectField, TextField } from './ui/Fields';
import { ActionGroup, PanelSection } from './ui/Layout';
export function LanPairing({
  project,
  snapshot,
  run,
  report,
}: {
  project: Project;
  snapshot: AgentSnapshot;
  run: (operation: () => Promise<AgentSnapshot | null>) => Promise<void>;
  report: (message: string) => void;
}): React.JSX.Element {
  const [appId, setAppId] = useState('');
  const [address, setAddress] = useState('');
  const [pending, setPending] = useState(false);
  const session = snapshot.lanPairings?.find(
    (session) => session.workspaceId === project.workspaceId,
  );
  const selected = address || snapshot.lanInterfaces?.[0]?.address || '';
  const action = async (operation: 'start' | 'stop'): Promise<void> => {
    setPending(true);
    try {
      await run(() =>
        window.bkb.lanPairing(
          operation === 'start'
            ? { operation, workspaceId: project.workspaceId, appId, address: selected }
            : { operation, workspaceId: project.workspaceId },
        ),
      );
    } finally {
      setPending(false);
    }
  };
  const copy = async (): Promise<void> => {
    if (!session || Date.now() >= session.expiresAt) return;
    try {
      await window.bkb.copyText(JSON.stringify(session.setup, null, 2));
    } catch (error) {
      report(error instanceof Error ? error.message : 'Could not copy LAN setup.');
    }
  };
  return (
    <PanelSection aria-label="LAN pairing">
      <h2>LAN pairing</h2>
      <p>
        Temporary development access for one workspace and native application ID. Loopback stays
        available.
      </p>
      <p>
        LAN uses unencrypted WebSocket traffic. Use a trusted network; tokens and captured data can
        be read on that network. Stop revokes the separate LAN token.
      </p>
      <LanControls
        snapshot={snapshot}
        appId={appId}
        address={selected}
        pending={pending}
        active={!!session}
        setAppId={setAppId}
        setAddress={setAddress}
        action={action}
        copy={copy}
      />
      <p role="status">
        {session
          ? `${session.endpoint} · ${session.appId} · Expires ${new Date(session.expiresAt).toLocaleTimeString()}.`
          : 'LAN pairing is off. Sessions expire after 15 minutes and are not restored after restarting BKB.'}
      </p>
    </PanelSection>
  );
}

function LanControls({
  snapshot,
  appId,
  address: selected,
  pending,
  active,
  setAppId,
  setAddress,
  action,
  copy,
}: {
  snapshot: AgentSnapshot;
  appId: string;
  address: string;
  pending: boolean;
  active: boolean;
  setAppId: (value: string) => void;
  setAddress: (value: string) => void;
  action: (operation: 'start' | 'stop') => Promise<void>;
  copy: () => Promise<void>;
}): React.JSX.Element {
  return (
    <>
      <Field>
        Network interface
        <SelectField
          aria-label="LAN network interface"
          value={selected}
          onChange={(event) => setAddress(event.target.value)}
        >
          <option value="" disabled>
            Select a private IPv4 interface
          </option>
          {(snapshot.lanInterfaces ?? []).map((item) => (
            <option key={item.name + item.address} value={item.address}>
              {item.name} · {item.address}
            </option>
          ))}
        </SelectField>
      </Field>
      <Field>
        Native application ID
        <TextField
          value={appId}
          placeholder="com.example.app"
          onChange={(event) => setAppId(event.target.value)}
        />
      </Field>
      <ActionGroup>
        <Button
          disabled={pending || !selected || !appId.trim()}
          onClick={() => {
            void action('start');
          }}
        >
          {pending ? 'Updating LAN pairing…' : active ? 'Replace LAN pairing' : 'Start LAN pairing'}
        </Button>
        <Button
          variant="danger"
          disabled={pending || !active}
          onClick={() => {
            void action('stop');
          }}
        >
          Stop LAN pairing
        </Button>
        <Button
          disabled={!active}
          onClick={() => {
            void copy();
          }}
        >
          Copy LAN setup
        </Button>
      </ActionGroup>
    </>
  );
}
