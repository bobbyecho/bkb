import { useEffect, useState } from 'react';
import type { NavigationPreferences, RenderRow, Target } from '@bkb/protocol';
import { sourceMouseMatches, sourceKeyMatches } from './source-input';
import { operationError } from './use-agent';
import { JumpToCode } from './ui/JumpToCode';
export function RenderSource({
  row,
  target,
}: {
  row: RenderRow;
  target: Target;
}): React.JSX.Element {
  const [preferences, setPreferences] = useState<NavigationPreferences>();
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    void window.bkb
      .getNavigationSettings()
      .then((settings) => {
        if (active) setPreferences(settings.preferences);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);
  async function open(): Promise<void> {
    if (!row.sourceEventId || busy) return;
    setBusy(true);
    setError('');
    try {
      await window.bkb.openRenderSource({
        workspaceId: target.workspaceId,
        targetId: target.id,
        runtimeInstanceId: target.runtimeInstanceId,
        instanceId: row.id,
        baselineId: row.latest.baselineId,
        eventId: row.sourceEventId,
      });
    } catch (failure) {
      setError(operationError(failure));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <JumpToCode
        busy={busy}
        disabledReason={
          row.source
            ? undefined
            : 'Source unavailable. Enable the development inspector Babel metadata plugin for application JSX.'
        }
        title={row.source ? `Open ${row.source.file}:${row.source.line} (${row.source.basis})` : ''}
        onClick={() => {
          void open();
        }}
        onAuxClick={(event) => {
          if (sourceMouseMatches(preferences, event)) {
            event.preventDefault();
            void open();
          }
        }}
        onKeyDown={(event) => {
          if (sourceKeyMatches(preferences, event)) {
            event.preventDefault();
            void open();
          }
        }}
      />
      {error && (
        <p className="detail-note" role="alert">
          {error}
        </p>
      )}
    </>
  );
}
