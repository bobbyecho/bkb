import { useContext } from 'react';
import type { ReactNode } from 'react';
import type { AgentSnapshot, PairingFileState, Project } from '@bkb/protocol';
import { Button } from './ui/Button';
import { StatusBadge } from './ui/StatusBadge';
import { NavigationContext } from './navigation';
import { useCopySdkSetup } from './ConnectionSections';

interface SetupActions {
  copySetup: ReactNode;
  verifyDevice: ReactNode;
  writeConfig: ReactNode;
  ignoreConfig: ReactNode;
}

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
  run,
}: {
  project: Project;
  snapshot: AgentSnapshot;
  report: (message: string) => void;
  run: (operation: () => Promise<AgentSnapshot | null>) => Promise<void>;
}): React.JSX.Element {
  const navigate = useContext(NavigationContext);
  const sdk = useCopySdkSetup(project, snapshot, report);
  const pairing = (action: 'write' | 'ignore'): void => {
    void run(() => window.bkb.pairingFile(project.workspaceId, action));
  };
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
    writeConfig: (
      <Button size="compact" variant="success" onClick={() => pairing('write')}>
        Write bkb.local.json
      </Button>
    ),
    ignoreConfig: (
      <Button size="compact" onClick={() => pairing('ignore')}>
        Add to .gitignore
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

function setupItems(project: Project, snapshot: AgentSnapshot, actions: SetupActions): SetupItem[] {
  const targets = snapshot.targets.filter(
    (target) => target.workspaceId === project.workspaceId && target.kind !== 'bundler',
  );
  const live = targets.filter((target) => target.status === 'connected');
  const bound = live.find((target) => target.binding);
  const metros = project.metroEndpoints ?? [];
  const pairing = snapshot.pairingFiles?.find((state) => state.workspaceId === project.workspaceId);
  return [
    { name: 'Project', state: 'done', detail: <code className="path">{project.root}</code> },
    configItem(pairing, actions),
    snapshot.tools?.adb
      ? { name: 'Tools', state: 'done', detail: <code className="path">{snapshot.tools.adb}</code> }
      : {
          name: 'Tools',
          state: 'needed',
          detail:
            'adb was not found. Install Android platform-tools or set ANDROID_HOME, then restart BKB.',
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
      : pairing?.metroPort
        ? {
            name: 'Metro',
            state: 'optional',
            detail: `Port ${pairing.metroPort} (from bkb.local.json).`,
          }
        : {
            name: 'Metro',
            state: 'optional',
            detail: 'Attach Metro below for bundler output and runtime console logs.',
          },
  ];
}

function configItem(state: PairingFileState | undefined, actions: SetupActions): SetupItem {
  const name = 'Config';
  if (state?.status === 'current')
    return {
      name,
      state: 'done',
      detail:
        `bkb.local.json pairs ${state.appId ?? 'this app'}.` +
        (state.ignored === false ? ' It is not in .gitignore.' : ''),
      action: state.ignored === false ? actions.ignoreConfig : actions.copySetup,
    };
  if (state?.status === 'needs-app-id')
    return {
      name,
      state: 'needed',
      detail: 'bkb.local.json is written. Set app.id to your native application ID.',
      action: actions.copySetup,
    };
  if (state?.status === 'foreign')
    return {
      name,
      state: 'needed',
      detail: 'bkb.local.json belongs to another BKB pairing. Copy this setup to replace it.',
      action: actions.copySetup,
    };
  return {
    name,
    state: 'needed',
    detail: 'Write the pairing file to the project root.',
    action: actions.writeConfig,
  };
}
