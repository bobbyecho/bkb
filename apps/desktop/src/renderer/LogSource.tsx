import { sourceMouseMatches, sourceKeyMatches } from './source-input';
import { useEffect, useRef, useState } from 'react';
import type { LogEvent, LogSourceResult, NavigationPreferences } from '@bkb/protocol';
import { Button } from './ui/Button';
import { Stack } from './ui/Layout';
import { operationError } from './use-agent';
export function LogSource({ event }: { event: LogEvent }): React.JSX.Element {
  const [result, setResult] = useState<LogSourceResult>();
  const [preferences, setPreferences] = useState<NavigationPreferences>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const resolve = async (): Promise<void> => {
    setBusy(true);
    setError('');
    try {
      const data = await window.bkb.inspectLogSource({
        workspaceId: event.workspaceId,
        targetId: event.targetId,
        runtimeInstanceId: event.runtimeInstanceId,
        eventId: event.eventId,
      });
      const settings = await window.bkb.getNavigationSettings();
      if (active.current) {
        setResult(data);
        setPreferences(settings.preferences);
      }
    } catch (failure) {
      if (active.current) setError(operationError(failure));
    } finally {
      if (active.current) setBusy(false);
    }
  };
  const open = async (id: string): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await window.bkb.openLogSource(id);
    } catch (failure) {
      if (active.current) setError(operationError(failure));
    } finally {
      if (active.current) setBusy(false);
    }
  };
  return (
    <Stack aria-label="Event source locations">
      <h3>Source locations</h3>
      <Button
        disabled={busy}
        onClick={() => {
          void resolve();
        }}
      >
        {busy ? 'Working…' : 'Resolve source locations'}
      </Button>
      {result?.frames.map((frame) => (
        <SourceFrameButton
          key={frame.id}
          frame={frame}
          preferences={preferences}
          busy={busy}
          open={() => {
            void open(frame.id);
          }}
        />
      ))}
      {result?.frames.some((frame) => frame.basis === 'live-metro') && (
        <p>Resolved using the current Metro source map. Earlier builds may differ.</p>
      )}
      {result?.unavailable.map((reason, index) => (
        <p key={index} role="status">
          {reason}
        </p>
      ))}
      {error && <p role="alert">{error}</p>}
    </Stack>
  );
}

function SourceFrameButton({
  frame,
  preferences,
  busy,
  open,
}: {
  frame: LogSourceResult['frames'][number];
  preferences: NavigationPreferences | undefined;
  busy: boolean;
  open: () => void;
}): React.JSX.Element {
  return (
    <Button
      disabled={busy}
      onClick={() => {
        open();
      }}
      onAuxClick={(input) => {
        if (sourceMouseMatches(preferences, input)) {
          input.preventDefault();
          open();
        }
      }}
      onKeyDown={(input) => {
        if (sourceKeyMatches(preferences, input)) {
          input.preventDefault();
          open();
        }
      }}
    >
      Open {frame.file}:{frame.line}:{frame.column}
    </Button>
  );
}
