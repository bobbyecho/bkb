import { useState } from 'react';
import type { Project } from '@bkb/protocol';
import { Button } from './ui/Button';
import { Field, TextField } from './ui/Fields';
import { ActionGroup, PanelSection } from './ui/Layout';

// Registers a Metro that is already running as an endpoint of the selected project. Saved
// endpoints stay in the list when that Metro is offline.
export function AttachMetroForm({
  project,
  attach,
  done,
}: {
  project: Project;
  attach: (workspaceId: string, endpoint: string) => Promise<void>;
  done: () => void;
}): React.JSX.Element {
  const [endpoint, setEndpoint] = useState('http://127.0.0.1:8081');
  return (
    <PanelSection aria-label="Attach Metro">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void attach(project.workspaceId, endpoint).then(done);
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
