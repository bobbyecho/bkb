import { useContext } from 'react';
import type { ReactNode } from 'react';
import type {
  AgentSnapshot,
  AppBuildState,
  MetroProcessState,
  PairingFileState,
  Project,
  Target,
} from '@bkb/protocol';
import { appBuild, buildApp, launchDevice } from './launch-target';
import { Button } from './ui/Button';
import { StatusBadge } from './ui/StatusBadge';
import { NavigationContext } from './navigation';
import { useCopySdkSetup } from './ConnectionSections';

interface SetupActions {
  buildApp: ReactNode;
  startMetro: ReactNode;
  stopMetro: ReactNode;
  restartMetro: ReactNode;
  manageMetro: ReactNode;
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

type MetroAction = 'start' | 'stop' | 'restart';

function metroButtons(act: (action: MetroAction) => void): {
  startMetro: ReactNode;
  restartMetro: ReactNode;
  stopMetro: ReactNode;
} {
  return {
    startMetro: (
      <Button size="compact" variant="success" onClick={() => act('start')}>
        Start Metro
      </Button>
    ),
    restartMetro: (
      <Button
        size="compact"
        title="Restart Metro with a cleared transform cache."
        onClick={() => act('restart')}
      >
        Restart Metro
      </Button>
    ),
    stopMetro: (
      <Button size="compact" variant="danger" onClick={() => act('stop')}>
        Stop Metro
      </Button>
    ),
  };
}

export function SetupChecklist({
  project,
  deviceId,
  snapshot,
  report,
  run,
}: {
  project: Project;
  deviceId: string;
  snapshot: AgentSnapshot;
  report: (message: string) => void;
  run: (operation: () => Promise<AgentSnapshot | null>) => Promise<void>;
}): React.JSX.Element {
  const navigate = useContext(NavigationContext);
  const sdk = useCopySdkSetup(project, snapshot, report);
  const metroAction = (action: MetroAction): void => {
    void run(() => window.bkb.metroProcess(project.workspaceId, action));
  };
  const pairing = (action: 'write' | 'ignore'): void => {
    void run(() => window.bkb.pairingFile(project.workspaceId, action));
  };
  const device = launchDevice(snapshot, deviceId);
  const items = setupItems(project, snapshot, {
    buildApp: device && (
      <Button
        size="compact"
        variant="info"
        title={`Build with the project's own tools and install on ${device.name}.`}
        onClick={() => buildApp(run, project.workspaceId, device.id)}
      >
        Build & install
      </Button>
    ),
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
    ...metroButtons(metroAction),
    manageMetro: (
      <Button size="compact" onClick={() => navigate('metro')}>
        Manage Metro
      </Button>
    ),
    writeConfig: (
      <Button size="compact" variant="success" onClick={() => pairing('write')}>
        Write bkb.config.json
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
    appItem(live, appBuild(snapshot, project.workspaceId), snapshot, actions),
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
    metroItem(
      snapshot.metroProcesses?.find((state) => state.workspaceId === project.workspaceId),
      pairing?.metroPort,
      actions,
    ),
  ];
}

function appItem(
  live: Target[],
  build: AppBuildState | undefined,
  snapshot: AgentSnapshot,
  actions: SetupActions,
): SetupItem {
  const name = 'App';
  if (live.length)
    return { name, state: 'done', detail: live.map((target) => target.name).join(', ') };
  const device =
    snapshot.devices.find((entry) => entry.id === build?.deviceId)?.name ?? build?.deviceId;
  if (build?.status === 'building')
    return { name, state: 'optional', detail: `Building for ${device}. Output is in Console.` };
  if (build?.status === 'failed')
    return { name, state: 'needed', detail: build.message, action: actions.buildApp };
  return {
    name,
    state: 'needed',
    detail: actions.buildApp
      ? 'Press Connect to open the installed app, or build and install it first.'
      : 'Select a device in the header to build and install the app.',
    action: actions.buildApp,
  };
}

function configItem(state: PairingFileState | undefined, actions: SetupActions): SetupItem {
  const name = 'Config';
  if (state?.status === 'current' && state.tracked)
    return {
      name,
      state: 'needed',
      detail:
        'bkb.config.json is tracked by git and holds a token. Run git rm --cached bkb.config.json and add it to .gitignore.',
      action: actions.ignoreConfig,
    };
  if (state?.status === 'current')
    return {
      name,
      state: 'done',
      detail:
        `bkb.config.json pairs ${state.appId ?? 'this app'}.` +
        (state.ignored === false ? ' It is not in .gitignore.' : ''),
      action: state.ignored === false ? actions.ignoreConfig : actions.copySetup,
    };
  if (state?.status === 'needs-app-id')
    return {
      name,
      state: 'needed',
      detail: 'bkb.config.json is written. Set app.id to your native application ID.',
      action: actions.copySetup,
    };
  if (state?.status === 'outdated')
    return {
      name,
      state: 'needed',
      detail:
        'bkb.config.json is in an earlier format that this version of BKB cannot connect to. Connect rewrites it.',
      action: actions.copySetup,
    };
  if (state?.status === 'foreign')
    return {
      name,
      state: 'needed',
      detail: 'bkb.config.json belongs to another BKB pairing. Copy this setup to replace it.',
      action: actions.copySetup,
    };
  return {
    name,
    state: 'needed',
    detail: 'Write the pairing file to the project root.',
    action: actions.writeConfig,
  };
}

function metroItem(
  state: MetroProcessState | undefined,
  port: number | undefined,
  actions: SetupActions,
): SetupItem {
  const name = 'Metro';
  const where = port ? `port ${port}` : 'its port';
  if (state?.status === 'running')
    return {
      name,
      state: 'done',
      detail: `Running on port ${state.port}${state.node ? ` with Node ${state.node}` : ''}.`,
      action: (
        <>
          {actions.restartMetro}
          {actions.stopMetro}
          {actions.manageMetro}
        </>
      ),
    };
  if (state?.status === 'starting')
    return {
      name,
      state: 'optional',
      detail: `Starting on port ${state.port}…`,
      action: (
        <>
          {actions.stopMetro}
          {actions.manageMetro}
        </>
      ),
    };
  if (state?.status === 'external')
    return {
      name,
      state: 'done',
      detail: `Already running on port ${state.port}, outside BKB.`,
      action: actions.manageMetro,
    };
  return {
    name,
    state: state?.status === 'error' ? 'needed' : 'optional',
    detail: state?.message ?? `BKB runs the project's Metro on ${where}.`,
    action: (
      <>
        {actions.startMetro}
        {actions.manageMetro}
      </>
    ),
  };
}
