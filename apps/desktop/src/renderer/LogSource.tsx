import { useEffect, useRef, useState } from 'react';
import type { LogEvent } from '@bkb/protocol';
import { logEventKey } from './EventList';
import { Button } from './ui/Button';
import { Icon } from './ui/Icon';
import { operationError } from './use-agent';

type Resolution =
  { kind: 'checking' } | { kind: 'ready'; id: string } | { kind: 'unavailable'; reason: string };

const NO_SOURCE = 'No source location for this log.';
const RETRIES = 3;

async function resolveSource(event: LogEvent): Promise<Resolution> {
  for (let attempt = 0; ; attempt++) {
    try {
      const result = await window.bkb.inspectLogSource({
        workspaceId: event.workspaceId,
        targetId: event.targetId,
        runtimeInstanceId: event.runtimeInstanceId,
        eventId: event.eventId,
      });
      const frame = result.frames[0];
      return frame
        ? { kind: 'ready', id: frame.id }
        : { kind: 'unavailable', reason: result.unavailable[0] ?? NO_SOURCE };
    } catch (failure) {
      const reason = operationError(failure);
      // The agent resolves two events at a time; quick selection changes wait their turn.
      if (/pending/i.test(reason) && attempt < RETRIES) {
        await new Promise((done) => setTimeout(done, 400));
        continue;
      }
      return { kind: 'unavailable', reason };
    }
  }
}

// "Jump to code": finds where the log call was made as soon as the event is selected, so the
// button is only enabled for logs the app's own code wrote, and one click opens the editor.
export function OpenSnippet({ event }: { event: LogEvent }): React.JSX.Element {
  const [resolution, setResolution] = useState<Resolution>({ kind: 'checking' });
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState('');
  const latest = useRef(event);
  latest.current = event;
  const key = logEventKey(event);
  useEffect(() => {
    let active = true;
    setResolution({ kind: 'checking' });
    setError('');
    void resolveSource(latest.current).then((next) => {
      if (active) setResolution(next);
    });
    return () => {
      active = false;
    };
  }, [key]);
  const open = async (): Promise<void> => {
    if (resolution.kind !== 'ready') return;
    setOpening(true);
    setError('');
    try {
      await window.bkb.openLogSource(resolution.id);
    } catch (failure) {
      // A source handle expires after a couple of minutes: resolve again and retry once.
      const again = await resolveSource(latest.current);
      if (again.kind === 'ready') {
        setResolution(again);
        await window.bkb.openLogSource(again.id).catch((retry: unknown) => {
          setError(operationError(retry));
        });
      } else setError(operationError(failure));
    } finally {
      setOpening(false);
    }
  };
  const title =
    resolution.kind === 'checking'
      ? 'Finding where this log was written…'
      : resolution.kind === 'unavailable'
        ? resolution.reason
        : 'Open the line that wrote this log in your editor';
  return (
    <>
      <Button
        size="compact"
        disabled={resolution.kind !== 'ready' || opening}
        title={title}
        onClick={() => {
          void open();
        }}
      >
        <Icon name="code" size={16} />
        Jump to code
      </Button>
      {error && (
        <p className="detail-note" role="alert">
          {error}
        </p>
      )}
    </>
  );
}
