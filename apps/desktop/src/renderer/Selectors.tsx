import { Field, SelectField } from './ui/Fields';
import type { AgentSnapshot, Project, Target } from '@bkb/protocol';

interface SelectorProps {
  snapshot: AgentSnapshot;
  project: Project | undefined;
  workspaceId: string;
  deviceId: string;
  targetId: string;
  metroEndpoint: string;
  selectMetro: (endpoint: string) => void;
  selectProject: (id: string) => void;
  selectDevice: (id: string) => void;
  selectTarget: (id: string) => void;
  runtimes: Target[];
}

export function Selectors(props: SelectorProps): React.JSX.Element {
  return (
    <div className="context-selectors" data-runtime-id={props.targetId}>
      <Field inline>
        Project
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
      </Field>
      <MetroSelector {...props} />
      <DeviceSelector {...props} />
      {props.runtimes.length > 1 && <AppSelector {...props} />}
    </div>
  );
}

// Shown only when the selected project and device have more than one live app runtime;
// otherwise the runtime follows the selection automatically.
function AppSelector(props: SelectorProps): React.JSX.Element {
  return (
    <Field inline>
      App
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
    </Field>
  );
}

function MetroSelector(props: SelectorProps): React.JSX.Element | null {
  const endpoints = props.project?.metroEndpoints ?? [];
  const isUnavailable = !['all', 'unbound', ...endpoints].includes(props.metroEndpoint);
  if (!endpoints.length && !isUnavailable) return null;
  return (
    <Field inline>
      Metro
      <SelectField
        compact
        aria-label="Metro"
        disabled={!props.project}
        value={props.metroEndpoint}
        onChange={(event) => props.selectMetro(event.target.value)}
      >
        <option value="all">All Metros (logs)</option>
        <option value="unbound">No Metro binding</option>
        {isUnavailable && (
          <option value={props.metroEndpoint}>Unavailable: {props.metroEndpoint}</option>
        )}
        {endpoints.map((endpoint) => (
          <option value={endpoint} key={endpoint}>
            {endpoint}
          </option>
        ))}
      </SelectField>
    </Field>
  );
}

function DeviceSelector(props: SelectorProps): React.JSX.Element {
  return (
    <Field inline>
      Device
      <SelectField
        compact
        aria-label="Device"
        disabled={!props.project}
        value={props.deviceId}
        onChange={(event) => props.selectDevice(event.target.value)}
      >
        <option value="all">All devices (logs)</option>
        <option value="unbound">Unbound runtimes</option>
        {!['all', 'unbound'].includes(props.deviceId) &&
          !props.snapshot.devices.some((entry) => entry.id === props.deviceId) && (
            <option value={props.deviceId}>Unavailable device</option>
          )}
        {props.snapshot.devices.map((device) => (
          <option key={device.id} value={device.id}>
            {device.name}
            {device.status === 'connected' ? '' : ' · ' + device.status}
            {props.snapshot.devices.filter((entry) => entry.name === device.name).length > 1
              ? ' · ' + device.id
              : ''}
          </option>
        ))}
      </SelectField>
    </Field>
  );
}
