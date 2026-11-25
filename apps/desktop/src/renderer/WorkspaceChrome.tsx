import { ProjectEditorSettings } from './ProjectEditorSettings';
import { Button, IconButton } from './ui/Button';
import { StatusBadge } from './ui/StatusBadge';
import { CheckboxField, Field, SelectField } from './ui/Fields';
import { Icon } from './ui/Icon';
import type { PluginState } from './plugin-state';
import { useDevicePanel } from './use-device-panel';
import { useNetworkBodyLimit } from './use-network-body-limit';
import { NETWORK_BODY_LIMITS_MB } from '@bkb/protocol';
import { PanelSection } from './ui/Layout';
import { Fragment, useEffect, useId, useState } from 'react';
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
  | 'zustand'
  | 'react-query'
  | 'assets'
  | 'images'
  | 'storage'
  | 'connections'
  | 'metro'
  | 'preferences';

export const destinationGroups: { label: string; items: { view: View; label: string }[] }[] = [
  {
    label: 'Runtime',
    items: [
      { view: 'console', label: 'Console' },
      { view: 'native-logs', label: 'Native Logs' },
      { view: 'network', label: 'Network' },
      { view: 'images', label: 'Images' },
      { view: 'storage', label: 'AsyncStorage' },
    ],
  },
  {
    label: 'Build',
    items: [{ view: 'assets', label: 'Assets' }],
  },
  {
    label: 'Plugins',
    items: [
      { view: 'renders', label: 'Re-renders' },
      { view: 'zustand', label: 'Zustand' },
      { view: 'react-query', label: 'React Query' },
    ],
  },
];
const settingsDestinations: { view: View; label: string }[] = [
  { view: 'connections', label: 'Setup' },
  { view: 'metro', label: 'Metro' },
  { view: 'preferences', label: 'Preferences' },
];
export const toolDestinations = destinationGroups.flatMap((group) => group.items);

type NavigationProps = {
  view: View;
  select: (view: View) => void;
  plugins: Partial<Record<View, PluginState>>;
  // Opens the command palette, which lists every command and its shortcut.
  openPalette: () => void;
};

// The status of a plugin item: a check when the app reports it, "Setup" when it does not.
// The visible marker is decorative and the status is the button's description, kept outside
// the button so it does not become part of the button's name.
function PluginMarker({ state }: { state: PluginState | undefined }): React.JSX.Element | null {
  if (state !== 'active' && state !== 'setup') return null;
  return (
    <span className="nav-marker" data-state={state} aria-hidden="true">
      {state === 'active' ? <Icon name="check" /> : 'Setup'}
    </span>
  );
}

function NavigationItem({
  destination,
  view,
  select,
  plugins,
  compact,
}: NavigationProps & {
  destination: { view: View; label: string };
  compact: boolean;
}): React.JSX.Element {
  const markerId = useId();
  const marked = plugins[destination.view] !== undefined && plugins[destination.view] !== 'unknown';
  return (
    <>
      <Button
        variant="navigation"
        aria-describedby={marked ? markerId : undefined}
        aria-current={view === destination.view ? 'page' : undefined}
        popoverTarget={compact ? 'debugging-tools-menu' : undefined}
        popoverTargetAction={compact ? 'hide' : undefined}
        onClick={() => select(destination.view)}
      >
        {destination.label}
        <PluginMarker state={plugins[destination.view]} />
      </Button>
      {marked && (
        <span id={markerId} className="visually-hidden">
          {plugins[destination.view] === 'active' ? 'On' : 'Needs setup'}
        </span>
      )}
    </>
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
          <Fragment key={destination.view}>
            {destination.view === 'preferences' && (
              <Button
                variant="navigation"
                popoverTarget={compact ? 'debugging-tools-menu' : undefined}
                popoverTargetAction={compact ? 'hide' : undefined}
                onClick={props.openPalette}
              >
                Shortcut
              </Button>
            )}
            <NavigationItem destination={destination} compact={compact} {...props} />
          </Fragment>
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
      <NetworkBodySetting />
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

function NetworkBodySetting(): React.JSX.Element {
  const [megabytes, setMegabytes] = useNetworkBodyLimit();
  return (
    <PanelSection>
      <h2>Captured values</h2>
      <Field>
        Network bodies and long log values kept in memory
        <SelectField
          aria-label="Network bodies and long log values kept in memory"
          value={String(megabytes)}
          onChange={(event) => setMegabytes(Number(event.target.value))}
        >
          {NETWORK_BODY_LIMITS_MB.map((value) => (
            <option key={value} value={value}>
              {value} MB
            </option>
          ))}
        </SelectField>
      </Field>
      <p>
        Copy reads full request and response bodies, and the Console detail reads long log
        arguments, from this memory. When it is full, the oldest go first and Copy falls back to the
        preview.
      </p>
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
