import { Preview } from './Preview';
import { PluginSetup } from './PluginSetup';
import { pluginState } from './plugin-state';
import type { AgentSnapshot } from '@bkb/protocol';
import { usePresentation } from './use-presentation';
import { StatusNote } from './ui/StatusNote';
import { RefreshStatus, useRefresh } from './RefreshControl';
import { useAutoBinding } from './use-auto-binding';
import { RuntimeTools } from './RuntimeTools';
import { Assets } from './Assets';
import { BundleAnalysis } from './BundleAnalysis';
import type { View } from './WorkspaceChrome';
import { Button, IconButton } from './ui/Button';
import { Logo } from './ui/Logo';
import { Icon } from './ui/Icon';
import { ConnectButton } from './ConnectButton';
import { buildApp, launchDevice } from './launch-target';
import { useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { useSystemTheme } from './use-theme';
import { useAgent } from './use-agent';
import { useSelection } from './use-selection';
import { Selectors } from './Selectors';
import { Connections } from './Connections';
import { LogTools } from './LogTools';
import { Preferences, Sidebar, StatusBar, toolDestinations } from './WorkspaceChrome';
import { DeviceColumn, Workbench } from './Workbench';
import { NavigationContext, ShowLogsContext } from './navigation';
import type { LogRequest } from './Console';
import { useWorkbenchLayout, useWorkbenchShortcuts } from './use-workbench';
import { useDevicePanel } from './use-device-panel';
import type { DevicePanel } from './use-device-panel';
import { CommandPalette } from './ui/CommandPalette';
import type { Command } from './ui/CommandPalette';
import { ActionGroup, Disclosure } from './ui/Layout';

export function App(): React.JSX.Element {
  useSystemTheme();
  const agent = useAgent();
  const selection = useSelection(agent.snapshot);
  const refresh = useRefresh({
    snapshot: agent.snapshot,
    workspaceId: selection.project?.workspaceId ?? '',
    targetId: selection.targetId,
    endpoint: selection.metroTarget,
  });
  const [view, setView] = useState<View>('console');
  const { layout, update, toggle } = useWorkbenchLayout();
  const panel = useDevicePanel();
  const [connecting, setConnecting] = useState(false);
  const select = (next: View): void => {
    if (next !== 'preview') setView(next);
    else if (panel.enabled) panel.setOpen(true);
    else setView('preferences');
  };
  const [logRequest, setLogRequest] = useState<LogRequest>();
  useFirstRunView(agent.snapshot, view, setView);
  const showLogs = (query: string): void => {
    setView('console');
    setLogRequest({ query, nonce: Date.now() });
  };
  const shell = useRef<HTMLDivElement>(null);
  const commands = useShellCommands({ agent, selection, refresh, panel, select, toggle });
  if (!agent.snapshot) return <Startup error={agent.error} />;
  const { run, report, error } = agent;
  const snapshot = agent.snapshot;
  const tools = { snapshot, selection, run, report };
  return (
    <NavigationContext.Provider value={select}>
      <ShowLogsContext.Provider value={showLogs}>
        <div className="app-shell" ref={shell} data-dock={panel.visible}>
          <div className="app-column">
            <AppHeader
              snapshot={snapshot}
              selection={selection}
              palette={() => toggle('palette')}
              panel={panel}
              run={run}
              connecting={connecting}
              setConnecting={setConnecting}
              connect={() => {
                void run(() => window.bkb.addProject());
              }}
            />
            <AppBody
              view={view}
              layout={layout}
              update={update}
              select={select}
              logRequest={logRequest}
              refresh={refresh}
              error={error}
              tools={tools}
            />
            <StatusBar snapshot={snapshot} />
          </div>
          {panel.visible && (
            <DevicePanelView
              panel={panel}
              shell={shell}
              snapshot={snapshot}
              selection={selection}
              refresh={refresh}
              connecting={connecting}
            />
          )}
          <CommandPalette
            open={layout.palette}
            commands={commands}
            close={() => update({ palette: false })}
          />
        </div>
      </ShowLogsContext.Provider>
    </NavigationContext.Provider>
  );
}

// Binding, the global shortcuts and the command palette entries of the shell.
function useShellCommands({
  agent,
  selection,
  refresh,
  panel,
  select,
  toggle,
}: {
  agent: ReturnType<typeof useAgent>;
  selection: ReturnType<typeof useSelection>;
  refresh: ReturnType<typeof useRefresh>;
  panel: DevicePanel;
  select: (view: View) => void;
  toggle: (key: 'sidebar' | 'drawer' | 'palette') => void;
}): Command[] {
  useAutoBinding(
    agent.snapshot,
    selection.project?.workspaceId ?? '',
    selection.targetId,
    selection.deviceId,
    agent.run,
  );
  useWorkbenchShortcuts({
    palette: () => toggle('palette'),
    sidebar: () => toggle('sidebar'),
    drawer: () => toggle('drawer'),
    dock: panel.toggle,
    tool: (index) => {
      const destination = toolDestinations[index];
      if (destination) select(destination.view);
    },
  });
  return [
    ...workbenchCommands(select, toggle, panel),
    ...projectCommands(agent, selection, refresh),
  ];
}

function DevicePanelView({
  panel,
  shell,
  snapshot,
  selection,
  refresh,
  connecting,
}: {
  panel: DevicePanel;
  shell: RefObject<HTMLDivElement | null>;
  snapshot: AgentSnapshot;
  selection: ReturnType<typeof useSelection>;
  refresh: ReturnType<typeof useRefresh>;
  connecting: boolean;
}): React.JSX.Element {
  return (
    <DeviceColumn
      panel={panel}
      root={shell}
      content={
        <Preview
          snapshot={snapshot}
          selection={selection}
          refresh={refresh}
          connecting={connecting}
          close={() => panel.setOpen(false)}
        />
      }
    />
  );
}

type WorkbenchState = ReturnType<typeof useWorkbenchLayout>;

function AppBody({
  view,
  layout,
  update,
  select,
  logRequest,
  refresh,
  error,
  tools,
}: {
  view: View;
  layout: WorkbenchState['layout'];
  update: WorkbenchState['update'];
  select: (view: View) => void;
  logRequest: LogRequest | undefined;
  refresh: ReturnType<typeof useRefresh>;
  error: string;
  tools: {
    snapshot: AgentSnapshot;
    selection: ReturnType<typeof useSelection>;
    run: ReturnType<typeof useAgent>['run'];
    report: (message: string) => void;
  };
}): React.JSX.Element {
  const { snapshot, selection, report } = tools;
  const plugins = {
    renders: pluginState(snapshot, selection.project?.workspaceId ?? '', 'reRenders'),
  };
  return (
    <div className="app-body">
      {layout.sidebar && <Sidebar view={view} select={select} plugins={plugins} />}
      <Workbench
        layout={layout}
        update={update}
        mainTab={view}
        main={
          <main className="main-workspace">
            <RefreshStatus state={refresh} />
            <PresentationStatus />
            <WorkspaceError error={error} dismiss={() => report('')} />
            <WorkspaceContent view={view} logRequest={logRequest} {...tools} />
          </main>
        }
        drawer={(tab) => <WorkspaceContent view={tab} {...tools} />}
      />
    </div>
  );
}

function workbenchCommands(
  select: (view: View) => void,
  toggle: (key: 'sidebar' | 'drawer' | 'palette') => void,
  panel: DevicePanel,
): Command[] {
  const tools = toolDestinations.map((destination, index) => ({
    id: destination.view,
    label: 'Go to ' + destination.label,
    hint: '⌘' + String(index + 1),
    run: () => select(destination.view),
  }));
  return [
    ...tools,
    { id: 'connections', label: 'Go to Setup', run: () => select('connections') },
    { id: 'preferences', label: 'Go to Preferences', run: () => select('preferences') },
    { id: 'drawer', label: 'Toggle drawer', hint: '⌘J', run: () => toggle('drawer') },
    ...(panel.enabled
      ? [{ id: 'dock', label: 'Show or hide device panel', hint: '⌥⌘B', run: panel.toggle }]
      : []),
    { id: 'sidebar', label: 'Toggle sidebar', hint: '⌘B', run: () => toggle('sidebar') },
  ];
}

function projectCommands(
  { snapshot, run }: ReturnType<typeof useAgent>,
  selection: ReturnType<typeof useSelection>,
  refresh: ReturnType<typeof useRefresh>,
): Command[] {
  const project = selection.project;
  const device = snapshot && launchDevice(snapshot, selection.deviceId);
  const reload: Command[] = refresh.disabled
    ? []
    : [{ id: 'reload', label: 'Reload app', run: () => void refresh.refresh() }];
  if (!project || !device) return reload;
  return [
    ...reload,
    {
      id: 'build-app',
      label: `Build & install on ${device.name}`,
      run: () => buildApp(run, project.workspaceId, device.id),
    },
  ];
}

// First launch without projects opens Setup; when the first app connects during that
// onboarding, Console follows so the developer sees its logs.
function useFirstRunView(
  snapshot: AgentSnapshot | undefined,
  view: View,
  setView: (view: View) => void,
): void {
  const onboarding = useRef<boolean | undefined>(undefined);
  useEffect(() => {
    if (!snapshot) return;
    if (onboarding.current === undefined) {
      onboarding.current = snapshot.projects.length === 0;
      if (onboarding.current) setView('connections');
      return;
    }
    if (!onboarding.current) return;
    if (snapshot.targets.some((target) => target.status === 'connected')) {
      onboarding.current = false;
      if (view === 'connections') setView('console');
    }
  }, [snapshot, view, setView]);
}

function AppHeader({
  snapshot,
  selection,
  palette,
  panel,
  connect,
  connecting,
  setConnecting,
  run,
}: {
  snapshot: AgentSnapshot;
  selection: ReturnType<typeof useSelection>;
  palette: () => void;
  panel: DevicePanel;
  connecting: boolean;
  setConnecting: (connecting: boolean) => void;
  connect: () => void;
  run: (operation: () => Promise<AgentSnapshot | null>) => Promise<void>;
}): React.JSX.Element {
  return (
    <header className="app-toolbar">
      <Logo className="wordmark" />
      <Selectors snapshot={snapshot} {...selection} addProject={connect} />
      <ActionGroup className="toolbar-actions">
        <ConnectButton
          snapshot={snapshot}
          selection={selection}
          run={run}
          connecting={connecting}
          setConnecting={setConnecting}
          onConnected={() => panel.setOpen(true)}
        />
        <Button
          size="compact"
          className="command-trigger"
          aria-label="Search or run a command"
          title="Search or run a command"
          onClick={palette}
        >
          <Icon name="search" />
          <kbd>⌘K</kbd>
        </Button>
        {panel.enabled && (
          <IconButton
            label={panel.visible ? 'Hide device panel' : 'Show device panel'}
            aria-pressed={panel.visible}
            aria-controls="device-dock"
            onClick={panel.toggle}
          >
            <Icon name="panel" />
          </IconButton>
        )}
      </ActionGroup>
    </header>
  );
}

function WorkspaceError({
  error,
  dismiss,
}: {
  error: string;
  dismiss: () => void;
}): React.JSX.Element | null {
  if (!error) return null;
  const message = describeError(error);
  return (
    <div className="error-banner" role="alert">
      <p>{message.summary}</p>
      {message.detail && (
        <Disclosure label="Details">
          <pre>{message.detail}</pre>
        </Disclosure>
      )}
      <Button onClick={dismiss}>Dismiss</Button>
    </div>
  );
}

// Device tooling errors carry the raw command; show a readable sentence first.
function describeError(error: string): { summary: string; detail?: string } {
  if (/^Command failed:/.test(error))
    return {
      summary: 'A device command failed. Check that the device is connected and the app is open.',
      detail: error,
    };
  const [first = error, ...rest] = error.split('\n');
  return rest.length ? { summary: first, detail: error } : { summary: error };
}

function PresentationStatus(): React.JSX.Element | null {
  const { error } = usePresentation();
  return error ? <StatusNote role="status">{error}</StatusNote> : null;
}

function Startup({ error }: { error: string }): React.JSX.Element {
  return (
    <main className="startup">
      <h1>
        <Logo className="wordmark" />
      </h1>
      <p role="status">{error || 'Starting the local debugging agent…'}</p>
    </main>
  );
}

function WorkspaceContent({
  view,
  snapshot,
  selection,
  run,
  report,
  logRequest,
}: {
  view: View;
  snapshot: AgentSnapshot;
  selection: ReturnType<typeof useSelection>;
  run: (operation: () => Promise<AgentSnapshot | null>) => Promise<void>;
  report: (message: string) => void;
  logRequest?: LogRequest | undefined;
}): React.JSX.Element {
  const rendersState = pluginState(snapshot, selection.project?.workspaceId ?? '', 'reRenders');
  return (
    <>
      {view === 'renders' && rendersState === 'setup' && (
        <PluginSetup project={selection.project} state={rendersState} run={run} />
      )}
      {(view === 'images' ||
        view === 'storage' ||
        view === 'network' ||
        (view === 'renders' && rendersState !== 'setup')) && (
        <RuntimeTools view={view} snapshot={snapshot} selection={selection} run={run} />
      )}
      {view === 'assets' && (
        <Assets
          project={selection.project}
          metroEndpoint={selection.metroTarget}
          platform={
            snapshot.devices.find((device) => device.id === selection.deviceId)?.platform ??
            'android'
          }
        />
      )}
      {view === 'bundle-analysis' && <BundleAnalysis project={selection.project} />}
      {(view === 'console' || view === 'native-logs') && (
        <LogTools
          view={view}
          snapshot={snapshot}
          selection={selection}
          run={run}
          report={report}
          logRequest={view === 'console' ? logRequest : undefined}
        />
      )}
      {view === 'connections' && (
        <Connections
          key={selection.project?.workspaceId ?? 'none'}
          project={selection.project}
          targetId={selection.targetId}
          deviceId={selection.deviceId}
          snapshot={snapshot}
          run={run}
          report={report}
        />
      )}
      {view === 'preferences' && <Preferences project={selection.project} run={run} />}
    </>
  );
}
