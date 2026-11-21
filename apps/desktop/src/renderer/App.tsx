import { Preview } from './Preview';
import type { AgentSnapshot } from '@bkb/protocol';
import { usePresentation } from './use-presentation';
import { StatusNote } from './ui/StatusNote';
import { RefreshControl, RefreshStatus, useRefresh } from './RefreshControl';
import { RuntimeTools } from './RuntimeTools';
import { Assets } from './Assets';
import { BundleAnalysis } from './BundleAnalysis';
import type { View } from './WorkspaceChrome';
import { Button } from './ui/Button';
import { Logo } from './ui/Logo';
import { useState } from 'react';
import { useSystemTheme } from './use-theme';
import { useAgent } from './use-agent';
import { useSelection } from './use-selection';
import { Selectors } from './Selectors';
import { Connections } from './Connections';
import { LogTools } from './LogTools';
import { Preferences, Sidebar, StatusBar } from './WorkspaceChrome';

export function App(): React.JSX.Element {
  useSystemTheme();
  const agent = useAgent();
  const selection = useSelection(agent.snapshot);
  const refresh = useRefresh({
    snapshot: agent.snapshot,
    workspaceId: selection.project?.workspaceId ?? '',
    targetId: selection.targetId,
    endpoint: selection.metroEndpoint,
  });
  const [view, setView] = useState<View>('console');
  if (!agent.snapshot) return <Startup error={agent.error} />;
  const { run, report, error } = agent;
  return (
    <div className="app-shell">
      <header className="app-toolbar">
        <Logo className="wordmark" />
        <Selectors snapshot={agent.snapshot} {...selection} />
        <RefreshControl state={refresh} />
        <Button
          variant="success"
          onClick={() => {
            void run(() => window.bkb.addProject());
          }}
        >
          Connect project
        </Button>
      </header>
      <div className="app-body">
        <Sidebar view={view} select={setView} />
        <main className="main-workspace">
          <RefreshStatus state={refresh} />
          <PresentationStatus />
          <WorkspaceError error={error} dismiss={() => report('')} />
          <WorkspaceContent
            view={view}
            snapshot={agent.snapshot}
            selection={selection}
            run={run}
            report={report}
          />
        </main>
      </div>
      <StatusBar snapshot={agent.snapshot} />
    </div>
  );
}

function WorkspaceError({
  error,
  dismiss,
}: {
  error: string;
  dismiss: () => void;
}): React.JSX.Element | null {
  return error ? (
    <p className="error-banner" role="alert">
      {error}
      <Button onClick={dismiss}>Dismiss</Button>
    </p>
  ) : null;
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
}: {
  view: View;
  snapshot: AgentSnapshot;
  selection: ReturnType<typeof useSelection>;
  run: (operation: () => Promise<AgentSnapshot | null>) => Promise<void>;
  report: (message: string) => void;
}): React.JSX.Element {
  return (
    <>
      {view === 'preview' && <Preview snapshot={snapshot} selection={selection} run={run} />}
      {(view === 'images' || view === 'storage' || view === 'network' || view === 'renders') && (
        <RuntimeTools view={view} snapshot={snapshot} selection={selection} run={run} />
      )}
      {view === 'assets' && (
        <Assets
          project={selection.project}
          metroEndpoint={selection.metroEndpoint}
          platform={
            snapshot.devices.find((device) => device.id === selection.deviceId)?.platform ??
            'android'
          }
        />
      )}
      {view === 'bundle-analysis' && <BundleAnalysis project={selection.project} />}
      {(view === 'console' || view === 'native-logs') && (
        <LogTools view={view} snapshot={snapshot} selection={selection} run={run} report={report} />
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
