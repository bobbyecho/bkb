import { addProjectAndSelect } from './add-project';
import { Preview } from './Preview';
import { NotificationStack } from './ui/Notifications';
import { PluginSetup } from './PluginSetup';
import { pluginState } from './plugin-state';
import type { PluginState } from './plugin-state';
import { pluginEntries, pluginEntryFor } from './plugins';
import type { AgentSnapshot } from '@bkb/protocol';
import { usePresentation } from './use-presentation';
import { StatusNote } from './ui/StatusNote';
import { RefreshControl, RefreshStatus, useRefresh } from './RefreshControl';
import { DeviceMenu } from './DeviceMenu';
import { useReloadShortcutHint } from './use-navigation-settings';
import { useAutoBinding } from './use-auto-binding';
import { RuntimeTools } from './RuntimeTools';
import { Assets } from './Assets';
import type { View } from './WorkspaceChrome';
import { Button, IconButton } from './ui/Button';
import { Logo } from './ui/Logo';
import { Icon } from './ui/Icon';
import { ConnectButton } from './ConnectButton';
import { AgentStopped } from './AgentStopped';
import { useConnect } from './use-connect';
import type { Connect } from './use-connect';
import { buildApp } from './launch-target';
import { launchDevice } from './device-state';
import { useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { useSystemTheme } from './use-theme';
import { useAgent } from './use-agent';
import { useSelection } from './use-selection';
import { Selectors } from './Selectors';
import { LogTools } from './LogTools';
import { Sidebar, StatusBar, toolDestinations } from './WorkspaceChrome';
import { DeviceColumn, Workbench } from './Workbench';
import { NavigationContext, ShowLogsContext } from './navigation';
import type { LogRequest } from './Console';
import { useWorkbenchLayout, useWorkbenchShortcuts } from './use-workbench';
import { useDevicePanel } from './use-device-panel';
import { useNetworkBodyLimitSync } from './use-network-body-limit';
import type { DevicePanel } from './use-device-panel';
import { CommandPalette } from './ui/CommandPalette';
import { configNeedsDecision } from './ConfigAlert';
import { ProjectPages } from './ProjectPages';
import { stopActionFor } from './metro-rows';
import { useMetroActions } from './use-metro-actions';
import type { MetroController } from './use-metro-actions';
import type { Command } from './ui/CommandPalette';
import { ActionGroup, Disclosure } from './ui/Layout';

// Choosing the Preview destination opens the device panel, or Preferences while it is off.
function viewSelector(panel: DevicePanel, setView: (view: View) => void): (view: View) => void {
  return (next) => {
    if (next !== 'preview') setView(next);
    else if (panel.enabled) panel.setOpen(true);
    else setView('preferences');
  };
}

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
  const metro = useMetroActions(agent.run);
  const launch = useConnect(agent.snapshot, selection, agent.run);
  const select = viewSelector(panel, setView);
  const [logRequest, setLogRequest] = useState<LogRequest>();
  useFirstRunView(agent.snapshot, view, setView);
  const showLogs = (query: string): void => {
    setView('console');
    setLogRequest({ query, nonce: Date.now() });
  };
  const shell = useRef<HTMLDivElement>(null);
  const inputs = { agent, selection, refresh, panel, select, toggle, metro, launch };
  const commands = useShellCommands(inputs);
  if (!agent.snapshot) return <Startup error={agent.error} run={agent.run} />;
  const { run, report, error } = agent;
  const snapshot = agent.snapshot;
  const tools = { snapshot, selection, run, report, metro, launch };
  return (
    <NavigationContext.Provider value={select}>
      <ShowLogsContext.Provider value={showLogs}>
        <div className="app-shell" ref={shell} data-dock={panel.visible}>
          <div className="app-column">
            <AppHeader
              snapshot={snapshot}
              selection={selection}
              panel={panel}
              launch={launch}
              refresh={refresh}
              connect={() => {
                void addProjectAndSelect(run, snapshot, selection.selectProject, () =>
                  window.bkb.addProject(),
                );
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
              connect={launch}
            />
          )}
          <CommandPalette
            open={layout.palette}
            commands={commands}
            close={() => update({ palette: false })}
          />
          {metro.dialog}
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
  metro,
  launch,
}: {
  agent: ReturnType<typeof useAgent>;
  selection: ReturnType<typeof useSelection>;
  refresh: ReturnType<typeof useRefresh>;
  panel: DevicePanel;
  select: (view: View) => void;
  toggle: (key: 'sidebar' | 'drawer' | 'palette') => void;
  metro: MetroController;
  launch: Connect;
}): Command[] {
  const reloadHint = useReloadShortcutHint();
  useAutoBinding(
    agent.snapshot,
    selection.project?.workspaceId ?? '',
    selection.targetId,
    selection.deviceId,
    agent.run,
  );
  useWorkbenchShortcuts({
    sidebar: () => toggle('sidebar'),
    dock: panel.toggle,
    connect: () => {
      if (!launch.disabled) launch.start();
    },
    tool: (index) => {
      const destination = toolDestinations[index];
      if (destination) select(destination.view);
    },
  });
  return [
    ...workbenchCommands(select, toggle, panel),
    ...(launch.disabled
      ? []
      : [{ id: 'connect', label: 'Connect', hint: '⌘⇧R', run: launch.start }]),
    ...projectCommands(agent, selection, refresh, reloadHint),
    ...metroCommands(agent.snapshot, metro),
  ];
}

function DevicePanelView({
  panel,
  shell,
  snapshot,
  selection,
  refresh,
  connect,
}: {
  panel: DevicePanel;
  shell: RefObject<HTMLDivElement | null>;
  snapshot: AgentSnapshot;
  selection: ReturnType<typeof useSelection>;
  refresh: ReturnType<typeof useRefresh>;
  connect: Connect;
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
          connect={connect}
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
    metro: MetroController;
    launch: Connect;
  };
}): React.JSX.Element {
  useNetworkBodyLimitSync();
  const { snapshot, selection, report } = tools;
  const plugins: Partial<Record<View, PluginState>> = {};
  for (const entry of pluginEntries)
    plugins[entry.view] = pluginState(
      snapshot,
      selection.project?.workspaceId ?? '',
      entry.capability,
    );
  return (
    <div className="app-body">
      {layout.sidebar && (
        <Sidebar
          view={view}
          select={select}
          plugins={plugins}
          attention={{
            'project-config': configNeedsDecision(
              snapshot.pairingFiles?.find(
                (state) => state.workspaceId === selection.project?.workspaceId,
              ),
            ),
          }}
          openPalette={() => update({ palette: true })}
        />
      )}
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
      <NotificationStack />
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
    { id: 'project', label: 'Go to Project overview', run: () => select('project') },
    { id: 'project-config', label: 'Go to Project config', run: () => select('project-config') },
    { id: 'projects', label: 'Go to Projects', run: () => select('projects') },
    { id: 'preferences', label: 'Go to Preferences', run: () => select('preferences') },
    { id: 'drawer', label: 'Toggle drawer', run: () => toggle('drawer') },
    ...(panel.enabled
      ? [{ id: 'dock', label: 'Show or hide device panel', hint: '⌘P', run: panel.toggle }]
      : []),
    { id: 'sidebar', label: 'Toggle sidebar', hint: '⌘B', run: () => toggle('sidebar') },
  ];
}

// "Stop Metro on port N" for every Metro BKB may stop. One that BKB did not start asks first.
function metroCommands(snapshot: AgentSnapshot | undefined, metro: MetroController): Command[] {
  return (snapshot?.metroServers ?? []).flatMap((server) => {
    const action = stopActionFor(server);
    if (!action || action.disabledReason) return [];
    return [
      {
        id: `stop-metro-${server.port}`,
        label: `Stop Metro on port ${server.port}`,
        run: () => metro.choose(server, action),
      },
    ];
  });
}

function projectCommands(
  { snapshot, run }: ReturnType<typeof useAgent>,
  selection: ReturnType<typeof useSelection>,
  refresh: ReturnType<typeof useRefresh>,
  reloadHint: string,
): Command[] {
  const project = selection.project;
  const device = snapshot && launchDevice(snapshot, selection.deviceId);
  const reload: Command[] = refresh.disabled
    ? []
    : [
        {
          id: 'reload',
          label: 'Reload app',
          ...(reloadHint ? { hint: reloadHint } : {}),
          run: () => void refresh.refresh(),
        },
      ];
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
      if (onboarding.current) setView('projects');
      return;
    }
    if (!onboarding.current) return;
    if (snapshot.targets.some((target) => target.status === 'connected')) {
      onboarding.current = false;
      if (view === 'projects') setView('console');
    }
  }, [snapshot, view, setView]);
}

function AppHeader({
  snapshot,
  selection,
  panel,
  connect,
  launch,
  refresh,
}: {
  snapshot: AgentSnapshot;
  selection: ReturnType<typeof useSelection>;
  panel: DevicePanel;
  launch: Connect;
  refresh: ReturnType<typeof useRefresh>;
  connect: () => void;
}): React.JSX.Element {
  return (
    <header className="app-toolbar">
      <Logo className="wordmark" />
      <Selectors snapshot={snapshot} {...selection} addProject={connect} />
      <ActionGroup className="toolbar-actions">
        <ConnectButton connect={launch} />
        {!panel.visible && <HeaderDeviceActions launch={launch} refresh={refresh} />}
        {panel.enabled && (
          <IconButton
            size="compact"
            label={panel.visible ? 'Hide device panel' : 'Show device panel'}
            aria-pressed={panel.visible}
            aria-controls="device-dock"
            onClick={panel.toggle}
          >
            <Icon name="phone" />
          </IconButton>
        )}
      </ActionGroup>
    </header>
  );
}

// The device panel's menu and Reload, kept in the header while the panel is closed.
function HeaderDeviceActions({
  launch,
  refresh,
}: {
  launch: Connect;
  refresh: ReturnType<typeof useRefresh>;
}): React.JSX.Element {
  return (
    <>
      <DeviceMenu
        canReset={!launch.disabled}
        canRefresh={!!launch.device}
        canRebuild={!launch.disabled}
        resetMetro={launch.reset}
        rebuildApp={launch.rebuild}
        canRunPreflight={!launch.disabled && launch.hasPreflight}
        runPreflight={launch.preflight}
        refreshDevice={() => {
          void window.bkb.refreshDevices().catch(() => undefined);
        }}
      />
      <RefreshControl state={refresh} />
    </>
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

function Startup({
  error,
  run,
}: {
  error: string;
  run: (operation: () => Promise<AgentSnapshot | null>) => Promise<void>;
}): React.JSX.Element {
  return (
    <main className={error ? 'startup startup--stopped' : 'startup'}>
      <h1>
        <Logo className="wordmark" />
      </h1>
      {error ? (
        <AgentStopped run={run} />
      ) : (
        <p role="status">Starting the local debugging agent…</p>
      )}
    </main>
  );
}

function AssetsView({
  snapshot,
  selection,
  launch,
}: {
  snapshot: AgentSnapshot;
  selection: ReturnType<typeof useSelection>;
  launch: Connect;
}): React.JSX.Element {
  const device = snapshot.devices.find((entry) => entry.id === selection.deviceId);
  return (
    <Assets
      project={selection.project}
      metroEndpoint={selection.metroTarget}
      platform={device?.platform ?? 'android'}
      connect={<ConnectButton connect={launch} />}
    />
  );
}

function WorkspaceContent({
  view,
  snapshot,
  selection,
  run,
  metro,
  launch,
  logRequest,
}: {
  view: View;
  snapshot: AgentSnapshot;
  selection: ReturnType<typeof useSelection>;
  run: (operation: () => Promise<AgentSnapshot | null>) => Promise<void>;
  metro: MetroController;
  launch: Connect;
  logRequest?: LogRequest | undefined;
}): React.JSX.Element {
  const entry = pluginEntryFor(view);
  const pluginStatus = entry
    ? pluginState(snapshot, selection.project?.workspaceId ?? '', entry.capability)
    : undefined;
  const toolView =
    view === 'storage' || view === 'network'
      ? view
      : entry && pluginStatus !== 'setup'
        ? entry.view
        : undefined;
  return (
    <>
      {entry && pluginStatus === 'setup' && (
        <PluginSetup
          entry={entry}
          project={selection.project}
          state={pluginStatus}
          metro={snapshot.metroProcesses?.find(
            (process) => process.workspaceId === selection.project?.workspaceId,
          )}
          run={run}
        />
      )}
      {toolView && (
        <RuntimeTools
          view={toolView}
          snapshot={snapshot}
          selection={selection}
          run={run}
          connect={<ConnectButton connect={launch} />}
        />
      )}
      {view === 'assets' && (
        <AssetsView snapshot={snapshot} selection={selection} launch={launch} />
      )}
      {(view === 'console' || view === 'native-logs') && (
        <LogTools
          view={view}
          snapshot={snapshot}
          selection={selection}
          run={run}
          logRequest={view === 'console' ? logRequest : undefined}
        />
      )}
      <ProjectPages view={view} snapshot={snapshot} selection={selection} run={run} metro={metro} />
    </>
  );
}
