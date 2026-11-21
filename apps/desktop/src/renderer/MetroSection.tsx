import { Button } from './ui/Button';
import { Field, TextField } from './ui/Fields';
import { ActionGroup, PanelSection } from './ui/Layout';
import { useState } from 'react';
import type { AgentSnapshot, Project } from '@bkb/protocol';

type ConnectionAction = (operation: () => Promise<AgentSnapshot | null>) => Promise<void>;
interface MetroProps {
  project: Project;
  snapshot: AgentSnapshot;
  run: ConnectionAction;
}

function SavedMetros({ project, snapshot, run }: MetroProps): React.JSX.Element {
  return (
    <ul className="saved-metros">
      {project.metroEndpoints.map((endpoint) => {
        const connectedCount = snapshot.targets.filter(
          (target) =>
            target.kind !== 'bundler' &&
            target.workspaceId === project.workspaceId &&
            target.metroEndpoint === endpoint &&
            target.status === 'connected',
        ).length;
        return (
          <li key={endpoint}>
            <div>
              <code>{endpoint}</code>
              <p className="muted">
                {connectedCount ? `${connectedCount} runtime(s) connected` : 'No attached runtime'}
              </p>
              {snapshot.metroOutputs
                ?.filter(
                  (output) =>
                    output.workspaceId === project.workspaceId && output.endpoint === endpoint,
                )
                .map((output) => (
                  <p key={output.endpoint} role="status">
                    {output.reason}
                  </p>
                ))}
            </div>
            <ActionGroup>
              <Button
                aria-label={`Reconnect ${endpoint}`}
                onClick={() => {
                  void run(() => window.bkb.addMetro(project.workspaceId, endpoint));
                }}
              >
                Reconnect
              </Button>
              <Button
                variant="danger"
                aria-label={`Forget ${endpoint}`}
                onClick={() => {
                  void run(() => window.bkb.removeMetro(project.workspaceId, endpoint));
                }}
              >
                Forget
              </Button>
              <Button
                aria-label={'Attach build output ' + endpoint}
                onClick={() => {
                  void run(() => window.bkb.attachMetroOutput(project.workspaceId, endpoint));
                }}
              >
                Attach build output
              </Button>
              {snapshot.metroOutputs?.some(
                (output) =>
                  output.workspaceId === project.workspaceId && output.endpoint === endpoint,
              ) && (
                <Button
                  aria-label={'Detach build output ' + endpoint}
                  onClick={() => {
                    void run(() => window.bkb.detachMetroOutput(project.workspaceId, endpoint));
                  }}
                >
                  Detach build output
                </Button>
              )}
            </ActionGroup>
          </li>
        );
      })}
    </ul>
  );
}

export function MetroSection(props: MetroProps): React.JSX.Element {
  const [endpoint, setEndpoint] = useState('http://127.0.0.1:8081');
  return (
    <PanelSection>
      <h2>Attach Metro</h2>
      <p>
        Register each bundler endpoint for this application. Saved endpoints remain available when
        Metro is offline.
      </p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void props.run(() => window.bkb.addMetro(props.project.workspaceId, endpoint));
        }}
      >
        <Field>
          Metro endpoint
          <TextField
            type="url"
            required
            value={endpoint}
            onChange={(event) => setEndpoint(event.target.value)}
          />
        </Field>
        <Button type="submit">Attach runtime</Button>
      </form>
      {props.project.metroEndpoints.length ? (
        <SavedMetros {...props} />
      ) : (
        <p>No saved Metro endpoints.</p>
      )}
      <p className="muted">
        Reconnect attaches BKB to the selected endpoint. Forget disconnects BKB and keeps your
        bundler running.
      </p>
    </PanelSection>
  );
}
