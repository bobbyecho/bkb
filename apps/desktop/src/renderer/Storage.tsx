import { Fragment, useState } from 'react';
import type { StorageSession } from '@bkb/protocol/storage-workbench';
import type { StorageKey, StorageRead } from '@bkb/protocol/storage-provider';
import {
  useStorageSessions,
  useStorageScope,
  useStorageKeys,
  useStorageValues,
} from './use-storage';
import { StorageDetail } from './StorageDetail';
import { keyIdentities } from './storage-key-identity';
import { Button } from './ui/Button';
import { DataTable, SelectableTableRow, TableAction } from './ui/DataTable';
import { EmptyState } from './ui/EmptyState';
import { InlineDetailRow } from './ui/InlineDetail';
import { InspectionPane } from './ui/InspectionPane';
import type { DetailControls } from './ui/InspectionPane';
import { DetailUnavailable } from './ui/DetailPanel';
import { StatusNote } from './ui/StatusNote';

const PAGE = 100;

// AsyncStorage of the running app: its keys and values, kept current without any controls.
export function Storage({
  workspaceId,
  targetId,
}: {
  workspaceId: string;
  targetId: string;
}): React.JSX.Element {
  const { sessions, ready, error } = useStorageSessions(workspaceId);
  const available = sessions.filter((session) => session.scope.targetId === targetId);
  const session = available.find((entry) => entry.status === 'connected') ?? available[0];
  return (
    <section className="ui-tool-view storage-view" aria-label="AsyncStorage">
      {error && <StatusNote role="alert">{error}</StatusNote>}
      {!ready ? null : session?.status === 'connected' ? (
        <StorageBrowser key={session.provider.instanceId} session={session} />
      ) : (
        <EmptyState icon="storage" title="No AsyncStorage data yet">
          {session?.reason ?? 'Keys and values from the app show up here once it is connected.'}
        </EmptyState>
      )}
    </section>
  );
}

function StorageBrowser({ session }: { session: StorageSession }): React.JSX.Element {
  const scope = useStorageScope(session);
  const keys = useStorageKeys(scope);
  const [selectedId, select] = useState('');
  const identities = keyIdentities(keys.keys);
  const [limit, setLimit] = useState(PAGE);
  const shown = keys.keys.slice(0, limit);
  const values = useStorageValues(
    scope,
    keys.listingId,
    shown.map((key) => key.id),
  );
  const selected = keys.keys.find((key) => identities.get(key.id) === selectedId);
  // Nothing is drawn until the first read finishes, so the view does not flash empty states.
  if (!keys.ready) return <></>;
  if (!keys.keys.length)
    return (
      <EmptyState icon="storage" title="No keys yet">
        {keys.error || 'AsyncStorage has no keys in the running app.'}
      </EmptyState>
    );
  const close = (): void => select('');
  const detail = (controls: DetailControls): React.JSX.Element =>
    selected ? (
      <StorageDetail
        key={selected.id}
        selected={selected}
        read={values.get(selected.id)}
        controls={controls}
      />
    ) : (
      <DetailUnavailable
        label="Value details"
        message="This key no longer exists."
        controls={controls}
      />
    );
  return (
    <InspectionPane
      scope={'storage:' + JSON.stringify(scope)}
      label="AsyncStorage"
      selectedId={selectedId}
      listReady={!keys.loading}
      close={close}
      inline
      list={({ wide }) => (
        <StorageRows
          keys={shown}
          values={values}
          more={keys.keys.length - limit}
          showMore={() => setLimit(limit + PAGE)}
          selectedId={selectedId}
          identities={identities}
          // A narrow pane opens the detail in place; choosing the open row closes it again.
          choose={(id) => select(!wide && id === selectedId ? '' : id)}
          detail={wide ? undefined : () => detail({ close, wide: true, label: 'AsyncStorage' })}
        />
      )}
      detail={detail}
    />
  );
}

function valueText(read: StorageRead | undefined): string {
  if (!read) return '…';
  if (read.status === 'missing') return '—';
  if (read.status === 'unavailable') return 'Unavailable';
  return read.preview.redacted ? '(redacted)' : read.preview.text;
}

function StorageRows({
  keys,
  values,
  more,
  showMore,
  selectedId,
  identities,
  choose,
  detail,
}: {
  keys: StorageKey[];
  values: Map<string, StorageRead>;
  more: number;
  showMore: () => void;
  selectedId: string;
  identities: Map<string, string>;
  choose: (id: string) => void;
  detail: (() => React.JSX.Element) | undefined;
}): React.JSX.Element {
  return (
    <>
      <DataTable caption="AsyncStorage" headers={['Key', 'Value']}>
        {keys.map((key) => {
          const identity = identities.get(key.id) ?? key.id;
          return (
            <Fragment key={key.id}>
              <SelectableTableRow selected={selectedId === identity}>
                <td className="ui-table-action-cell">
                  <TableAction
                    data-inspection-key={identity}
                    selected={selectedId === identity}
                    onClick={() => choose(identity)}
                  >
                    <span className="code path">{key.label}</span>
                  </TableAction>
                </td>
                <td>
                  <span className="code storage-value">{valueText(values.get(key.id))}</span>
                </td>
              </SelectableTableRow>
              {detail && selectedId === identity && (
                <InlineDetailRow colSpan={2} close={() => choose(identity)}>
                  {detail()}
                </InlineDetailRow>
              )}
            </Fragment>
          );
        })}
      </DataTable>
      {more > 0 && (
        <div className="ui-list-more">
          <Button onClick={showMore}>Show more ({more})</Button>
        </div>
      )}
    </>
  );
}
