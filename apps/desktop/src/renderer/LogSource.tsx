import { useEffect, useRef, useState } from 'react';
import type { LogEvent } from '@bkb/protocol';
import { Button } from './ui/Button';
import { Icon } from './ui/Icon';
import { operationError } from './use-agent';

// "Jump to code": resolves where the log call was made and opens that line in the editor.
// Resolving can take a moment (it may ask Metro for its source map), so it happens on click.
export function OpenSnippet({ event }: { event: LogEvent }): React.JSX.Element {
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const open = async (): Promise<void> => {
    setBusy(true);
    setMessage('');
    try {
      const result = await window.bkb.inspectLogSource({
        workspaceId: event.workspaceId,
        targetId: event.targetId,
        runtimeInstanceId: event.runtimeInstanceId,
        eventId: event.eventId,
      });
      const frame = result.frames[0];
      if (frame) await window.bkb.openLogSource(frame.id);
      else if (active.current)
        setMessage(result.unavailable[0] ?? 'No source location for this event.');
    } catch (failure) {
      if (active.current) setMessage(operationError(failure));
    } finally {
      if (active.current) setBusy(false);
    }
  };
  return (
    <>
      <Button
        size="compact"
        disabled={busy}
        title="Open the line that logged this event in your editor"
        onClick={() => {
          void open();
        }}
      >
        <Icon name="code" size={16} />
        {busy ? 'Opening…' : 'Jump to code'}
      </Button>
      {message && (
        <p className="detail-note" role="alert">
          {message}
        </p>
      )}
    </>
  );
}
