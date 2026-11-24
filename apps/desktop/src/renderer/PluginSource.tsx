import { useState } from 'react';
import type { Target } from '@bkb/protocol';
import { Button } from './ui/Button';
import { ActionGroup, Stack } from './ui/Layout';
import { operationError } from './use-agent';

// Where a plugin entry comes from, with a button that opens it in the editor. The main process
// finds the file from the retained event, so only the event is named here.
export function PluginSource({
  target,
  eventId,
  source,
  meaning,
}: {
  target: Target;
  eventId: string;
  source: { file: string; line: number; column: number } | null;
  meaning: string;
}): React.JSX.Element {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!source) return <p>No source location: the Babel plugin did not wrap this call.</p>;
  const open = async (): Promise<void> => {
    setBusy(true);
    setError('');
    try {
      await window.bkb.openPluginSource({
        workspaceId: target.workspaceId,
        targetId: target.id,
        runtimeInstanceId: target.runtimeInstanceId,
        eventId,
      });
    } catch (failure) {
      setError(operationError(failure));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Stack aria-label="Source">
      <p className="code path">
        {source.file}:{source.line}:{source.column} · {meaning}
      </p>
      <ActionGroup>
        <Button disabled={busy} onClick={() => void open()}>
          {busy ? 'Opening…' : 'Open in editor'}
        </Button>
      </ActionGroup>
      {error && <p role="alert">{error}</p>}
    </Stack>
  );
}
