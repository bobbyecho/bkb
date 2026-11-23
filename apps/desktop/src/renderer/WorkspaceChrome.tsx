import { ProjectEditorSettings } from './ProjectEditorSettings';
import { Button, IconButton } from './ui/Button';
import { StatusBadge } from './ui/StatusBadge';
import { CheckboxField, Field, SelectField } from './ui/Fields';
import { useDevicePanel } from './use-device-panel';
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

export const destinationGroups: { label: string; items: { view: View; label: string }[] }[] = [
  {
    label: 'Logs',
    items: [
      { view: 'console', label: 'Console' },
      { view: 'native-logs', label: 'Native Logs' },
    ],
  },
  {
    label: 'Runtime data',
    items: [
      { view: 'network', label: 'Network' },
      { view: 'renders', label: 'Re-renders' },
      { view: 'images', label: 'Images' },
      { view: 'storage', label: 'Storage' },
    ],
  },
  {
    label: 'Build',
    items: [
      { view: 'assets', label: 'Assets' },
      { view: 'bundle-analysis', label: 'Bundle Analysis' },
    ],
  },
];
const settingsDestinations: { view: View; label: string }[] = [
  { view: 'connections', label: 'Setup' },
  { view: 'preferences', label: 'Preferences' },
];
export const toolDestinations = destinationGroups.flatMap((group) => group.items);

type NavigationProps = { view: View; select: (view: View) => void };

function NavigationItem({
  destination,
  view,
  select,
  compact,
}: NavigationProps & {
  destination: { view: View; label: string };
  compact: boolean;
}): React.JSX.Element {
  return (
    <Button
      variant="navigation"
      aria-current={view === destination.view ? 'page' : undefined}
      popoverTarget={compact ? 'debugging-tools-menu' : undefined}
      popoverTargetAction={compact ? 'hide' : undefined}
      onClick={() => select(destination.view)}
    >
      {destination.label}
    </Button>
  );
}

function NavigationItems({
  compact = false,
  ...props
}: NavigationProps & { compact?: boolean }): React.JSX.Element {
  return (
    <>
      {destinationGroups.map((group) => (
        <div key={group.label} className="nav-group" role="group" aria-label={group.label}>
          <span className="nav-label" aria-hidden="true">
            {group.label}
          </span>
          {group.items.map((destination) => (
            <NavigationItem
              key={destination.view}
              destination={destination}
              compact={compact}
              {...props}
            />
          ))}
        </div>
      ))}
      <div className="nav-group nav-bottom">
        {settingsDestinations.map((destination) => (
          <NavigationItem
            key={destination.view}
            destination={destination}
            compact={compact}
            {...props}
          />
        ))}
      </div>
    </>
  );
}

export function Sidebar(props: NavigationProps): React.JSX.Element {
  return (
    <nav aria-label="Debugging tools" id="debugging-tools">
      <div className="nav-desktop">
        <NavigationItems {...props} />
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
  const notice = snapshot.notices.at(-1) ?? 'Capture is scoped to each project and runtime.';
  return (
    <footer className="status-bar">
      <StatusBadge tone="success">Local agent ready</StatusBadge>
      <span>
        {snapshot.targets.filter((target) => target.status === 'connected').length} runtimes;{' '}
        {snapshot.droppedEvents} dropped events
      </span>
      <span className="status-notice" title={notice}>
        {notice}
      </span>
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
      <DevicePreviewSetting />
      <SourceNavigationSettings />
      {project && <ProjectEditorSettings key={project.workspaceId} project={project} />}
      <ProjectPreference project={project} run={run} />
    </section>
  );
}

function DevicePreviewSetting(): React.JSX.Element {
  const panel = useDevicePanel();
  return (
    <PanelSection>
      <h2>Device preview</h2>
      <CheckboxField
        checked={panel.enabled}
        onChange={(event) => panel.setEnabled(event.target.checked)}
      >
        Show the device panel and live preview
      </CheckboxField>
      <p>Turn this off to stop mirroring the device. Reload still works with the shortcut.</p>
    </PanelSection>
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
