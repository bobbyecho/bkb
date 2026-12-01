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
import { appBuild, buildApp } from './launch-target';
import { launchDevice } from './device-state';
import { Button } from './ui/Button';
import { ProjectFacts } from './ProjectFacts';
import { SetupRow, SetupSummary } from './SetupRows';
import type { SetupItem } from './SetupRows';
import { NavigationContext } from './navigation';

interface SetupActions {
  buildApp: ReactNode;
  openProjects: ReactNode;
  openConfig: ReactNode;
  verifyDevice: ReactNode;
  refreshDevices: ReactNode;
  writeConfig: ReactNode;
}

export function SetupChecklist({
  project,
  deviceId,
  snapshot,
  run,
}: {
  project: Project;
  deviceId: string;
  snapshot: AgentSnapshot;
  run: (operation: () => Promise<AgentSnapshot | null>) => Promise<void>;
}): React.JSX.Element {
  const navigate = useContext(NavigationContext);
  const device = launchDevice(snapshot, deviceId);
  const link = (label: string, view: 'project-config' | 'projects' | 'preview'): ReactNode => (
    <Button size="compact" onClick={() => navigate(view)}>
      {label}
    </Button>
  );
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
    verifyDevice: link('Verify in Preview', 'preview'),
    openProjects: link('Open Projects', 'projects'),
    openConfig: link('Open Config', 'project-config'),
    refreshDevices: (
      <Button size="compact" onClick={() => void run(() => window.bkb.refreshDevices())}>
        Refresh devices
      </Button>
    ),
    writeConfig: (
      <Button
        size="compact"
        variant="success"
        onClick={() => void run(() => window.bkb.pairingFile(project.workspaceId, 'write'))}
      >
        Write bkb.config.json
      </Button>
    ),
  });
  const nextName = items.find((item) => item.state === 'needed')?.name;
  return (
    <div className="setup-checklist">
      <ProjectFacts project={project} readiness={<SetupSummary items={items} />} />
      <ul aria-label="Project readiness">
        {items.map((item) => (
          <SetupRow key={item.name} item={item} isNext={item.name === nextName} />
        ))}
      </ul>
    </div>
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
          action: actions.refreshDevices,
        }
      : {
          name: 'Device',
          state: live.length ? 'needed' : 'optional',
          detail: 'Verify the app process to enable Preview and Native Logs.',
          action: live.length ? actions.verifyDevice : actions.refreshDevices,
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

// The application IDs of the file, per platform: "Android com.orders, iOS com.orders".
function pairedApps(state: PairingFileState): string {
  const apps = [
    state.android ? `Android ${state.android.id}` : '',
    state.ios ? `iOS ${state.ios.id}` : '',
  ].filter(Boolean);
  return apps.join(', ') || 'this app';
}

function configItem(state: PairingFileState | undefined, actions: SetupActions): SetupItem {
  const name = 'Config';
  if (state?.status === 'invalid')
    return { name, state: 'needed', detail: state.problem, action: actions.openConfig };
  if (state?.approval === 'pending')
    return {
      name,
      state: 'needed',
      detail: 'bkb.config.json changed and waits for your decision.',
      action: actions.openConfig,
    };
  if (state?.status === 'current')
    return {
      name,
      state: 'done',
      detail: `bkb.config.json pairs ${pairedApps(state)}.`,
      action: actions.openConfig,
    };
  if (state?.status === 'needs-app-id')
    return {
      name,
      state: 'needed',
      detail:
        'bkb.config.json is written. Set android.id and ios.id to your native application IDs.',
      action: actions.openConfig,
    };
  if (state?.status === 'outdated')
    return {
      name,
      state: 'needed',
      detail:
        'bkb.config.json is in an earlier format that this version of BKB cannot connect to. Connect rewrites it.',
      action: actions.openConfig,
    };
  if (state?.status === 'foreign')
    return {
      name,
      state: 'needed',
      detail: 'bkb.config.json belongs to another BKB pairing. Open Config to replace it.',
      action: actions.openConfig,
    };
  return {
    name,
    state: 'needed',
    detail: 'Write the pairing file to the project root.',
    action: actions.writeConfig,
  };
}

// Metro is managed under Projects: here only whether it runs.
function metroItem(
  state: MetroProcessState | undefined,
  port: number | undefined,
  actions: SetupActions,
): SetupItem {
  const name = 'Metro';
  const action = actions.openProjects;
  if (state?.status === 'running')
    return {
      name,
      state: 'done',
      detail: `Running on port ${state.port}${state.node ? ` with Node ${state.node}` : ''}.`,
      action,
    };
  if (state?.status === 'starting')
    return { name, state: 'optional', detail: `Starting on port ${state.port}…`, action };
  if (state?.status === 'external')
    return {
      name,
      state: 'done',
      detail: `Already running on port ${state.port}, outside BKB.`,
      action,
    };
  return {
    name,
    state: state?.status === 'error' ? 'needed' : 'optional',
    detail:
      state?.message ??
      `Press Connect: BKB runs the project's Metro on ${port ? `port ${port}` : 'its port'}.`,
    action,
  };
}
