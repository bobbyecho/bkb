import { useState } from 'react';
import { useCopyText } from './use-copy-text';
import type { AgentSnapshot, Project } from '@bkb/protocol';
import { Button } from './ui/Button';
import { SelectField, TextField } from './ui/Fields';
import { ActionGroup } from './ui/Layout';
import { SettingRow } from './ui/SettingRow';
export function LanPairing({
  project,
  snapshot,
  run,
}: {
  project: Project;
  snapshot: AgentSnapshot;
  run: (operation: () => Promise<AgentSnapshot | null>) => Promise<void>;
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
  const copyText = useCopyText();
  const copy = (): void => {
    if (!session || Date.now() >= session.expiresAt) return;
    copyText(JSON.stringify(session.setup, null, 2), 'the LAN setup');
  };
  return (
    <>
      <SettingRow
        stacked
        label="Temporary development access"
        description="For one workspace and native application ID. Loopback stays available. LAN uses unencrypted WebSocket traffic: use a trusted network, because tokens and captured data can be read on it. Stop revokes the separate LAN token."
      />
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
      <SettingRow
        stacked
        label="Status"
        description={
          session
            ? `${session.endpoint} · ${session.appId} · Expires ${new Date(session.expiresAt).toLocaleTimeString()}.`
            : 'LAN pairing is off. Sessions expire after 15 minutes and are not restored after restarting BKB.'
        }
      />
    </>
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
  copy: () => void;
}): React.JSX.Element {
  return (
    <>
      <SettingRow label="Network interface">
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
      </SettingRow>
      <SettingRow label="Native application ID">
        <TextField
          className="config-input"
          aria-label="Native application ID"
          value={appId}
          placeholder="com.example.app"
          onChange={(event) => setAppId(event.target.value)}
        />
      </SettingRow>
      <LanActions
        disabled={!selected || !appId.trim()}
        pending={pending}
        active={active}
        action={action}
        copy={copy}
      />
    </>
  );
}

function LanActions({
  disabled,
  pending,
  active,
  action,
  copy,
}: {
  disabled: boolean;
  pending: boolean;
  active: boolean;
  action: (operation: 'start' | 'stop') => Promise<void>;
  copy: () => void;
}): React.JSX.Element {
  return (
    <SettingRow stacked label="Actions">
      <ActionGroup>
        <Button
          disabled={pending || disabled}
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
            copy();
          }}
        >
          Copy LAN setup
        </Button>
      </ActionGroup>
    </SettingRow>
  );
}
