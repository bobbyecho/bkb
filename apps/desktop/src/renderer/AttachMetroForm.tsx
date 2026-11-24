import { useState } from 'react';
import type { AgentSnapshot, Project } from '@bkb/protocol';
import { Button } from './ui/Button';
import { Field, TextField } from './ui/Fields';
import { ActionGroup, PanelSection } from './ui/Layout';

// Registers a Metro that is already running as an endpoint of the selected project. Saved
// endpoints stay in the list when that Metro is offline.
export function AttachMetroForm({
  project,
  run,
  scan,
  done,
}: {
  project: Project;
  run: (operation: () => Promise<AgentSnapshot | null>) => Promise<void>;
  // Looks at the ports again, so the new row shows whether that Metro answers.
  scan: () => Promise<void>;
  done: () => void;
}): React.JSX.Element {
  const [endpoint, setEndpoint] = useState('http://127.0.0.1:8081');
  return (
    <PanelSection aria-label="Attach Metro">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void run(() => window.bkb.addMetro(project.workspaceId, endpoint))
            .then(scan)
            .then(done);
        }}
      >
        <Field>
          Metro endpoint for {project.name}
          <TextField
            type="url"
            required
            autoFocus
            value={endpoint}
            onChange={(event) => setEndpoint(event.target.value)}
          />
        </Field>
        <ActionGroup>
          <Button type="submit">Attach</Button>
          <Button onClick={done}>Cancel</Button>
        </ActionGroup>
      </form>
    </PanelSection>
  );
}
