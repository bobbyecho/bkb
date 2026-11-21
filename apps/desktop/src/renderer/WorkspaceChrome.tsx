import { ProjectEditorSettings } from './ProjectEditorSettings';
import { Button, IconButton } from './ui/Button';
import { StatusBadge } from './ui/StatusBadge';
import { Field, SelectField } from './ui/Fields';
import { PanelSection } from './ui/Layout';
import { useEffect, useState } from 'react';
import { applyTheme, readThemePreference } from './use-theme';
import type { ThemePreference } from './use-theme';
import type { AgentSnapshot, Project } from '@bkb/protocol';
import { SourceNavigationSettings } from './SourceNavigationSettings';

export type View =
  | 'preview'
  | 'console'
  | 'native-logs'
  | 'network'
  | 'renders'
  | 'assets'
  | 'bundle-analysis'
  | 'images'
  | 'storage'
  | 'connections'
  | 'preferences';

const destinations: { view: View; label: string }[] = [
  { view: 'preview', label: 'Preview' },
  { view: 'console', label: 'Console' },
  { view: 'native-logs', label: 'Native Logs' },
  { view: 'network', label: 'Network' },
  { view: 'renders', label: 'Re-renders' },
  { view: 'assets', label: 'Assets' },
  { view: 'images', label: 'Images' },
  { view: 'storage', label: 'Storage' },
  { view: 'bundle-analysis', label: 'Bundle Analysis' },
  { view: 'connections', label: 'Connections' },
  { view: 'preferences', label: 'Preferences' },
];

type NavigationProps = { view: View; select: (view: View) => void };

function NavigationItems({
  view,
  select,
  compact = false,
}: NavigationProps & { compact?: boolean }): React.JSX.Element {
  return (
    <>
      {destinations.map((destination) => (
        <Button
          key={destination.view}
          variant="navigation"
          aria-current={view === destination.view ? 'page' : undefined}
          popoverTarget={compact ? 'debugging-tools-menu' : undefined}
          popoverTargetAction={compact ? 'hide' : undefined}
          onClick={() => select(destination.view)}
        >
          {destination.label}
        </Button>
      ))}
    </>
  );
}

export function Sidebar(props: NavigationProps): React.JSX.Element {
  return (
    <nav aria-label="Debugging tools">
      <div className="nav-desktop">
        <span className="nav-label">Workspace</span>
        <NavigationItems {...props} />
        <span className="muted nav-label">Development build</span>
      </div>
      <div className="nav-compact">
        <IconButton
          label="Debugging tools"
          variant="ghost"
          className="tools-trigger"
          popoverTarget="debugging-tools-menu"
        >
          <span aria-hidden="true">…</span>
        </IconButton>
      </div>
      <div className="nav-popup" id="debugging-tools-menu" popover="auto">
        <NavigationItems {...props} compact />
      </div>
    </nav>
  );
}

export function StatusBar({ snapshot }: { snapshot: AgentSnapshot }): React.JSX.Element {
  return (
    <footer className="status-bar">
      <StatusBadge tone="success">Local agent ready</StatusBadge>
      <span>
        {snapshot.targets.filter((target) => target.status === 'connected').length} runtimes;{' '}
        {snapshot.droppedEvents} dropped events
      </span>
      <span>{snapshot.notices.at(-1) ?? 'Capture is scoped to each project and runtime.'}</span>
    </footer>
  );
}

export function Preferences({
  project,
  run,
}: {
  project: Project | undefined;
  run: (operation: () => Promise<AgentSnapshot | null>) => Promise<void>;
}): React.JSX.Element {
  const [theme, setTheme] = useState<ThemePreference>(readThemePreference);
  useEffect(() => {
    applyTheme(theme);
    localStorage.setItem('bkb.theme', theme);
  }, [theme]);
  return (
    <section className="preferences-view">
      <h1>Preferences</h1>
      <PanelSection>
        <h2>Appearance</h2>
        <p>Choose a theme. Text remains at least 14px in every view.</p>
        <Field>
          Theme
          <SelectField
            aria-label="Theme"
            value={theme}
            onChange={(event) => {
              const value = event.target.value;
              if (value === 'system' || value === 'light' || value === 'dark') setTheme(value);
            }}
          >
            <option value="system">System</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </SelectField>
        </Field>
      </PanelSection>
      <SourceNavigationSettings />
      {project && <ProjectEditorSettings key={project.workspaceId} project={project} />}
      <ProjectPreference project={project} run={run} />
    </section>
  );
}

function ProjectPreference({
  project,
  run,
}: {
  project: Project | undefined;
  run: (operation: () => Promise<AgentSnapshot | null>) => Promise<void>;
}): React.JSX.Element {
  return (
    <PanelSection>
      <h2>Connected project</h2>
      <p>
        Remove the project from BKB and disconnect its runtimes. Your application files are
        preserved.
      </p>
      <Button
        variant="danger"
        disabled={!project}
        onClick={() => {
          if (project) void run(() => window.bkb.removeProject(project.workspaceId));
        }}
      >
        Remove selected project
      </Button>
    </PanelSection>
  );
}
