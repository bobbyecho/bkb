import { useCallback, useState } from 'react';
import type { QueryEntry, Target, TimelineEntry } from '@bkb/protocol';
import { describeCacheEvent } from '@bkb/protocol';
import { Button } from './ui/Button';
import { ActionGroup, PanelSection } from './ui/Layout';
import { StatusBadge } from './ui/StatusBadge';
import { PluginSource } from './PluginSource';
import { formatUpdateTime } from './store-update-rows';
import { actionNote, refetchBlocker, STATUS_LABEL } from './query-actions';
import { sendQueryCommand } from './plugin-requests';
import { operationError } from './use-agent';
import { RemoteValueView } from './RemoteValueView';
import { useRemoteValue } from './use-remote-value';

// One query: its state, Refetch and Invalidate for it alone, the data it holds, and what
// happened to it lately.
export function ReactQueryDetail({
  entry,
  target,
  timeline,
}: {
  entry: QueryEntry;
  target: Target;
  timeline: TimelineEntry[];
}): React.JSX.Element {
  const row = entry.row;
  const connected = target.status === 'connected';
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const { clientId, queryId } = row;
  const load = useCallback(
    () => sendQueryCommand(target, { operation: 'read-data', clientId, queryId }),
    [target, clientId, queryId],
  );
  const { state: data, refresh } = useRemoteValue(load, connected, entry.id + row.updatedAt);
  const command = { clientId: row.clientId, queryId: row.queryId };
  const run = async (action: 'refetch' | 'invalidate'): Promise<void> => {
    setBusy(true);
    setNote('');
    try {
      setNote(
        actionNote(action, await sendQueryCommand(target, { operation: action, ...command })),
      );
    } catch (failure) {
      setNote(operationError(failure));
    } finally {
      setBusy(false);
    }
  };
  const blocker = refetchBlocker(row, connected);
  return (
    <>
      <PanelSection>
        <h2 className="code">{row.key}</h2>
        <p>
          <StatusBadge tone={row.status === 'error' ? 'danger' : 'neutral'}>
            {STATUS_LABEL[row.status]}
          </StatusBadge>{' '}
          {row.observers} {row.observers === 1 ? 'observer' : 'observers'} · fetched{' '}
          {row.fetchCount} {row.fetchCount === 1 ? 'time' : 'times'} · client {row.clientId}
        </p>
        <PluginSource
          target={target}
          eventId={entry.eventId}
          source={row.source}
          meaning="where the query client is created"
        />
        <ActionGroup>
          <Button disabled={busy || !!blocker} title={blocker} onClick={() => void run('refetch')}>
            Refetch
          </Button>
          <Button
            disabled={busy || !connected}
            title={connected ? undefined : 'The app is disconnected.'}
            onClick={() => void run('invalidate')}
          >
            Invalidate
          </Button>
        </ActionGroup>
        {note && <p role="status">{note}</p>}
      </PanelSection>
      <PanelSection>
        <h3>Data</h3>
        <RemoteValueView state={data} refresh={refresh} label="Query data" />
      </PanelSection>
      <PanelSection>
        <h3>Recent events</h3>
        <RecentEvents queryId={row.queryId} timeline={timeline} />
      </PanelSection>
    </>
  );
}

function RecentEvents({
  queryId,
  timeline,
}: {
  queryId: string;
  timeline: TimelineEntry[];
}): React.JSX.Element {
  const recent = timeline
    .filter(
      (entry) =>
        (entry.event.kind === 'query' || entry.event.kind === 'request') &&
        entry.event.queryId === queryId,
    )
    .slice(-10)
    .reverse();
  if (!recent.length) return <p>Nothing has happened to this query since BKB started listening.</p>;
  return (
    <ul className="ui-event-list">
      {recent.map((entry) => (
        <li key={entry.id}>
          <span className="code">{formatUpdateTime(entry.timestamp)}</span>{' '}
          {describeCacheEvent(entry.event).text}
        </li>
      ))}
    </ul>
  );
}
