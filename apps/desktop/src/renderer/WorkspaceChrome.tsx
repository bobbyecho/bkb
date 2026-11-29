import { Button, IconButton } from './ui/Button';
import { StatusBadge } from './ui/StatusBadge';
import { Icon } from './ui/Icon';
import type { PluginState } from './plugin-state';
import { useId } from 'react';
import type { AgentSnapshot } from '@bkb/protocol';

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
  | 'project'
  | 'project-config'
  | 'projects'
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
// What changes with the project select is under Project; the rest is under Workspace.
const projectDestinations: { view: View; label: string }[] = [
  { view: 'project', label: 'Overview' },
  { view: 'project-config', label: 'Config' },
];
const workspaceDestinations: { view: View; label: string }[] = [
  { view: 'projects', label: 'Projects' },
  { view: 'preferences', label: 'Preferences' },
];
export const toolDestinations = destinationGroups.flatMap((group) => group.items);

type NavigationProps = {
  view: View;
  select: (view: View) => void;
  plugins: Partial<Record<View, PluginState>>;
  // Items that need the developer's attention get a red dot.
  attention?: Partial<Record<View, boolean>>;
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
  attention,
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
        {attention?.[destination.view] && (
          <span className="nav-attention" role="img" aria-label="Needs attention" />
        )}
      </Button>
      {marked && (
        <span id={markerId} className="visually-hidden">
          {plugins[destination.view] === 'active' ? 'On' : 'Needs setup'}
        </span>
      )}
    </>
  );
}

function NavigationGroup({
  label,
  items,
  compact,
  ...props
}: NavigationProps & {
  label: string;
  items: { view: View; label: string }[];
  compact: boolean;
}): React.JSX.Element {
  return (
    <div className="nav-group" role="group" aria-label={label}>
      <span className="nav-label" aria-hidden="true">
        {label}
      </span>
      {items.map((destination) => (
        <NavigationItem
          key={destination.view}
          destination={destination}
          compact={compact}
          {...props}
        />
      ))}
    </div>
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
        <NavigationGroup label="Project" items={projectDestinations} compact={compact} {...props} />
        <NavigationGroup
          label="Workspace"
          items={workspaceDestinations}
          compact={compact}
          {...props}
        />
        <Button
          variant="navigation"
          popoverTarget={compact ? 'debugging-tools-menu' : undefined}
          popoverTargetAction={compact ? 'hide' : undefined}
          onClick={props.openPalette}
        >
          Shortcut
        </Button>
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
