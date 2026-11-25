import { useState } from 'react';
import type { Target } from '@bkb/protocol';
import type { DetailFact } from './ui/DetailFacts';
import { JumpToCode } from './ui/JumpToCode';
import { operationError } from './use-agent';

export interface SourceLocation {
  file: string;
  line: number;
  column: number;
}

// The "Created in" fact: where the store or query client is created, file first, cut from the
// start when it is long so the file name and line stay visible.
export function createdInFact(source: SourceLocation | null): DetailFact {
  return source
    ? {
        label: 'Created in',
        value: '',
        pathStart: `${source.file}:${source.line}:${source.column}`,
      }
    : { label: 'Created in', value: 'Unknown', mono: false };
}

// "Jump to code" for a plugin entry. The main process finds the file from the retained event, so
// only the event is named here. Without a location the button is disabled and says why.
export function PluginJump({
  target,
  eventId,
  source,
}: {
  target: Target;
  eventId: string;
  source: SourceLocation | null;
}): React.JSX.Element {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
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
    <>
      <JumpToCode
        busy={busy}
        disabledReason={
          source ? undefined : 'No source location: the Babel plugin did not wrap this call.'
        }
        onClick={() => void open()}
      />
      {error && (
        <p className="detail-note" role="alert">
          {error}
        </p>
      )}
    </>
  );
}
