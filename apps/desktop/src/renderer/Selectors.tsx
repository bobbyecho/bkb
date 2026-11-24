import { SelectField } from './ui/Fields';
import { IconButton } from './ui/Button';
import { Icon } from './ui/Icon';
import type { AgentSnapshot, Project, Target } from '@bkb/protocol';

interface SelectorProps {
  snapshot: AgentSnapshot;
  project: Project | undefined;
  workspaceId: string;
  deviceId: string;
  targetId: string;
  selectProject: (id: string) => void;
  selectDevice: (id: string) => void;
  selectTarget: (id: string) => void;
  runtimes: Target[];
  addProject: () => void;
}

export function Selectors(props: SelectorProps): React.JSX.Element {
  return (
    <div className="context-selectors" data-runtime-id={props.targetId}>
      <div className="context-project">
        <SelectField
          compact
          aria-label="Project"
          value={props.workspaceId}
          onChange={(event) => props.selectProject(event.target.value)}
        >
          <option value="" disabled>
            Select project
          </option>
          {props.workspaceId && !props.project && (
            <option value={props.workspaceId}>Unavailable project</option>
          )}
          {props.snapshot.projects.map((project) => (
            <option key={project.workspaceId} value={project.workspaceId}>
              {project.name}
              {props.snapshot.projects.filter((entry) => entry.name === project.name).length > 1
                ? ` (${project.root})`
                : ''}
            </option>
          ))}
        </SelectField>
        <IconButton label="Add project" size="compact" onClick={props.addProject}>
          <Icon name="folder" />
        </IconButton>
      </div>
      <DeviceSelector {...props} />
      {showApps(props) && <AppSelector {...props} />}
    </div>
  );
}

function showApps(props: SelectorProps): boolean {
  const gone =
    props.targetId !== 'all' && !props.runtimes.some((entry) => entry.id === props.targetId);
  return props.runtimes.length > 1 || gone;
}

// Shown when the selected project and device have more than one live app runtime, or when
// the selected app disconnected and its retained history is still shown; otherwise the
// runtime follows the selection automatically.
function AppSelector(props: SelectorProps): React.JSX.Element {
  return (
    <SelectField
      compact
      aria-label="App / runtime"
      value={props.targetId}
      onChange={(event) => props.selectTarget(event.target.value)}
    >
      <option value="all">All apps</option>
      {props.runtimes.map((target) => (
        <option key={target.id} value={target.id}>
          {target.name}
          {props.runtimes.filter((entry) => entry.name === target.name).length > 1
            ? ' · ' + target.runtimeInstanceId.slice(0, 8)
            : ''}
        </option>
      ))}
    </SelectField>
  );
}

function DeviceSelector(props: SelectorProps): React.JSX.Element {
  return (
    <SelectField
      compact
      aria-label="Device"
      disabled={!props.project}
      value={props.deviceId}
      onChange={(event) => props.selectDevice(event.target.value)}
    >
      <option value="all" hidden>
        Select device
      </option>
      {props.deviceId !== 'all' &&
        !props.snapshot.devices.some((entry) => entry.id === props.deviceId) && (
          <option value={props.deviceId}>Unavailable device</option>
        )}
      {props.snapshot.devices.map((device) => (
        <option key={device.id} value={device.id}>
          {device.name}
          {device.platform === 'android' && device.osVersion
            ? ' · Android ' + device.osVersion
            : ''}
          {device.status === 'connected' ? '' : ' · ' + device.status}
          {props.snapshot.devices.filter((entry) => entry.name === device.name).length > 1
            ? ' · ' + device.id
            : ''}
        </option>
      ))}
    </SelectField>
  );
}
