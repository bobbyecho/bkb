import { RuntimeCapabilities } from './RuntimeCapabilities';
import type { AgentSnapshot, Project, RuntimeIdentity } from '@bkb/protocol';
import { PanelSection } from './ui/Layout';
import { StatusBadge } from './ui/StatusBadge';

export function ConnectionGuide({
  project,
  snapshot,
}: {
  project: Project;
  snapshot: AgentSnapshot;
}): React.JSX.Element {
  const targets = snapshot.targets.filter(
    (target) => target.kind !== 'bundler' && target.workspaceId === project.workspaceId,
  );
  const connected = targets.filter((target) => target.status === 'connected');
  return (
    <PanelSection aria-label="Connection setup guide">
      <h2>Connect and inspect</h2>
      <ol className="connection-steps">
        <li>
          <strong>1. Workspace registered</strong>
          <p className="code path">{project.root}</p>
        </li>
        <li>
          <strong>2. Choose an integration</strong>
          <p>
            Use the custom logging SDK for app-defined events, attach a Metro runtime for supported
            JS console capture, or add optional Images or read-only Storage integration. These paths
            can be used independently.
          </p>
        </li>
        <li>
          <strong>3. Select the app connection</strong>
          <p>
            {connected.length
              ? `${connected.length} connected runtime(s). Choose one in App / runtime for Images; Console can aggregate this workspace.`
              : 'No connected runtime yet. Copy SDK setup below or attach your Metro endpoint, then open the development app.'}
          </p>
        </li>
        <li>
          <strong>4. Check tool coverage</strong>
          <p>
            An SDK connection does not prove its device, native process or Metro binding. Separately
            reported connections remain separate until verified.
          </p>
        </li>
      </ol>
      <p className="muted">
        Expo requires an app-specific development/native build. Expo Go is unsupported. No project
        script runs during folder registration.
      </p>
    </PanelSection>
  );
}
export function RuntimeConnections({
  project,
  snapshot,
}: {
  project: Project;
  snapshot: AgentSnapshot;
}): React.JSX.Element {
  const targets = snapshot.targets.filter(
    (target) => target.kind !== 'bundler' && target.workspaceId === project.workspaceId,
  );
  return (
    <PanelSection aria-label="Workspace runtime connections">
      <h2>App connections</h2>
      {!targets.length && <p>No runtime has paired with this workspace.</p>}
      <ul className="runtime-connections">
        {targets.map((target) => {
          const identity = snapshot.registry?.runtimes.find(
            (runtime) =>
              runtime.targetId === target.id && runtime.workspaceId === project.workspaceId,
          );
          const providers = (snapshot.images ?? []).filter(
            (session) =>
              session.scope.targetId === target.id &&
              session.scope.runtimeInstanceId === target.runtimeInstanceId &&
              !['disconnected', 'error'].includes(session.status),
          );
          return (
            <li key={target.id}>
              <div>
                <strong>{target.name}</strong>{' '}
                <StatusBadge tone={target.status === 'connected' ? 'success' : 'neutral'}>
                  {target.status}
                </StatusBadge>
              </div>
              <p className="code path">{target.runtimeInstanceId}</p>
              <p>
                {target.source === 'sdk'
                  ? 'Authenticated SDK connection'
                  : 'Metro runtime connection'}
                {providers.length
                  ? `; Images: ${providers.map((session) => session.provider.providerId).join(', ')}`
                  : ''}
              </p>
              <p className="muted">
                {describeOrigins(snapshot, identity)} Names alone do not link connections.
              </p>
              <RuntimeCapabilities runtime={identity} />
            </li>
          );
        })}
      </ul>
    </PanelSection>
  );
}

function describeOrigins(snapshot: AgentSnapshot, runtime: RuntimeIdentity | undefined): string {
  if (!runtime) return 'Binding evidence is unavailable.';
  const metro =
    runtime.metro.status === 'registered'
      ? snapshot.registry?.metros.find(
          (metro) =>
            runtime.metro.status === 'registered' && metro.metroId === runtime.metro.metroId,
        )
      : undefined;
  const device =
    runtime.native.status === 'verified'
      ? 'Device reference: ' + runtime.native.deviceId
      : 'Device/process binding: unbound';
  return (metro ? 'Metro: ' + metro.endpoint : 'Metro binding: unbound') + '. ' + device + '.';
}
