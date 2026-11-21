import { useContext } from 'react';
import type { ReactNode } from 'react';
import type { AgentSnapshot, Project } from '@bkb/protocol';
import { Button } from './ui/Button';
import { StatusBadge } from './ui/StatusBadge';
import { NavigationContext } from './navigation';
import { useCopySdkSetup } from './ConnectionSections';

interface SetupItem {
  name: string;
  state: 'done' | 'needed' | 'optional';
  detail: ReactNode;
  action?: ReactNode;
}

const badges = {
  done: { tone: 'success', label: 'Done' },
  needed: { tone: 'warning', label: 'To do' },
  optional: { tone: 'neutral', label: 'Optional' },
} as const;

export function SetupChecklist({
  project,
  snapshot,
  report,
}: {
  project: Project;
  snapshot: AgentSnapshot;
  report: (message: string) => void;
}): React.JSX.Element {
  const navigate = useContext(NavigationContext);
  const sdk = useCopySdkSetup(project, snapshot, report);
  const items = setupItems(project, snapshot, {
    copySetup: (
      <Button size="compact" onClick={sdk.copy}>
        {sdk.copied ? 'Setup copied' : 'Copy SDK setup'}
      </Button>
    ),
    verifyDevice: (
      <Button size="compact" onClick={() => navigate('preview')}>
        Verify in Preview
      </Button>
    ),
  });
  return (
    <ul className="setup-checklist" aria-label="Setup checklist">
      {items.map((item) => (
        <li key={item.name}>
          <StatusBadge tone={badges[item.state].tone}>{badges[item.state].label}</StatusBadge>
          <strong>{item.name}</strong>
          <span className="setup-detail">{item.detail}</span>
          {item.action}
        </li>
      ))}
    </ul>
  );
}

function setupItems(
  project: Project,
  snapshot: AgentSnapshot,
  actions: { copySetup: ReactNode; verifyDevice: ReactNode },
): SetupItem[] {
  const targets = snapshot.targets.filter(
    (target) => target.workspaceId === project.workspaceId && target.kind !== 'bundler',
  );
  const live = targets.filter((target) => target.status === 'connected');
  const bound = live.find((target) => target.binding);
  const metros = project.metroEndpoints ?? [];
  return [
    { name: 'Project', state: 'done', detail: <code className="path">{project.root}</code> },
    targets.some((target) => target.source === 'sdk')
      ? {
          name: 'SDK',
          state: 'done',
          detail: 'bkb.local.json is paired with this project.',
          action: actions.copySetup,
        }
      : {
          name: 'SDK',
          state: 'needed',
          detail: 'Save the copied setup as bkb.local.json and call createLogger.',
          action: actions.copySetup,
        },
    live.length
      ? { name: 'App', state: 'done', detail: live.map((target) => target.name).join(', ') }
      : { name: 'App', state: 'needed', detail: 'Open the development build on a device.' },
    bound?.binding
      ? {
          name: 'Device',
          state: 'done',
          detail:
            snapshot.devices.find((device) => device.id === bound.binding?.deviceId)?.name ??
            bound.binding.deviceId,
        }
      : {
          name: 'Device',
          state: live.length ? 'needed' : 'optional',
          detail: 'Verify the app process to enable Preview and Native Logs.',
          action: live.length ? actions.verifyDevice : undefined,
        },
    metros.length
      ? { name: 'Metro', state: 'done', detail: metros.join(', ') }
      : {
          name: 'Metro',
          state: 'optional',
          detail: 'Attach Metro below for bundler output and runtime console logs.',
        },
  ];
}
