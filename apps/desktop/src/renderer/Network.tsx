import { Fragment, useState } from 'react';
import { networkRows } from '@bkb/protocol';
import type { LogEvent, Target, NetworkRow } from '@bkb/protocol';
import { NetworkDetail } from './NetworkDetail';
import { methodTone, statusTone } from './network-tone';
import { Button } from './ui/Button';
import { SelectField } from './ui/Fields';
import { EmptyState } from './ui/EmptyState';
import { DetailUnavailable } from './ui/DetailPanel';
import { DataTable, SelectableTableRow, TableAction } from './ui/DataTable';
import { InspectionPane } from './ui/InspectionPane';
import type { DetailControls } from './ui/InspectionPane';
import { InlineDetailRow } from './ui/InlineDetail';
import { ClearButton, PauseButton, Toolbar } from './ui/Toolbar';
import { FollowTail } from './ui/FollowTail';
import type { CapturePause } from './use-capture-pause';

interface NetworkFilter {
  query: string;
  status: 'all' | 'errors';
  sort: 'chronological' | 'slowest';
}

function filterRows(rows: NetworkRow[], filter: NetworkFilter): NetworkRow[] {
  const query = filter.query.toLowerCase();
  const matching = rows.filter((row) => {
    const event = row.start ?? row.latest;
    return (
      (event.method + ' ' + event.url).toLowerCase().includes(query) &&
      (filter.status === 'all' ||
        (row.end && (row.end.outcome !== 'response' || (row.end.status ?? 0) >= 400)))
    );
  });
  if (filter.sort === 'slowest')
    return matching.sort((a, b) => (b.end?.durationMs ?? -1) - (a.end?.durationMs ?? -1));
  // networkRows lists the newest first; the list reads oldest to newest and follows the end.
  return matching.reverse();
}

export function Network({
  target,
  events,
  clear,
  pause,
}: {
  target: Target | undefined;
  events: LogEvent[];
  clear: () => void;
  pause: CapturePause;
}): React.JSX.Element {
  const [filter, setFilter] = useState<NetworkFilter>({
    query: '',
    status: 'all',
    sort: 'chronological',
  });
  const [selectedId, select] = useState('');
  const result = target ? networkRows(events, target) : { rows: [] };
  const rows = filterRows(result.rows, filter);
  const selected = rows.find((row) => row.id === selectedId);
  const change = (next: Partial<NetworkFilter>): void => {
    setFilter((previous) => ({ ...previous, ...next }));
    select('');
  };
  return (
    <section className="ui-tool-view network-view" aria-label="Network">
      <NetworkToolbar
        filter={filter}
        change={change}
        pause={pause}
        canClear={!!target && !!result.rows.length}
        clear={() => {
          select('');
          clear();
        }}
      />
      {!target || !rows.length ? (
        <NetworkEmpty
          filtered={!!result.rows.length}
          paused={pause.paused}
          reset={() => change({ query: '', status: 'all' })}
        />
      ) : (
        <NetworkInspection
          target={target}
          rows={rows}
          selected={selected}
          selectedId={selectedId}
          select={select}
          follow={filter.sort === 'chronological'}
        />
      )}
    </section>
  );
}

// A wide pane shows the detail beside the list; a narrow one opens it in place under its row
// (the accordion of Console and AsyncStorage), so the list stays on screen.
function NetworkInspection({
  target,
  rows,
  selected,
  selectedId,
  select,
  follow,
}: {
  target: Target;
  rows: NetworkRow[];
  selected: NetworkRow | undefined;
  selectedId: string;
  select: (id: string) => void;
  follow: boolean;
}): React.JSX.Element {
  const close = (): void => select('');
  const detail = (controls: DetailControls): React.JSX.Element =>
    selected ? (
      <NetworkDetail row={selected} target={target} controls={controls} />
    ) : (
      <DetailUnavailable
        label="Request details"
        message="This request is no longer retained."
        controls={controls}
      />
    );
  return (
    <InspectionPane
      scope={'network:' + target.id + ':' + target.runtimeInstanceId}
      label="Network"
      selectedId={selected?.id ?? ''}
      close={close}
      inline
      list={({ wide }) => (
        <>
          <NetworkTable
            rows={rows}
            selectedId={selected?.id ?? ''}
            // Choosing the open row of the accordion closes it again.
            select={(id) => select(!wide && id === selectedId ? '' : id)}
            detail={wide ? undefined : () => detail({ close, wide: true, label: 'Network' })}
          />
          {/* While a row is open in place, new requests do not pull the list to the end. */}
          <FollowTail count={rows.length} active={follow && (wide || !selected)} />
        </>
      )}
      detail={detail}
    />
  );
}

function NetworkToolbar({
  filter,
  change,
  pause,
  canClear,
  clear,
}: {
  pause: CapturePause;
  filter: NetworkFilter;
  change: (next: Partial<NetworkFilter>) => void;
  canClear: boolean;
  clear: () => void;
}): React.JSX.Element {
  return (
    <Toolbar
      search={{
        value: filter.query,
        onChange: (query) => change({ query }),
        label: 'Search requests',
        title: 'Filter by method or URL',
      }}
      selectCount={2}
      selects={
        <>
          <SelectField
            aria-label="Request status"
            value={filter.status}
            onChange={(event) =>
              change({ status: event.target.value === 'errors' ? 'errors' : 'all' })
            }
          >
            <option value="all">All requests</option>
            <option value="errors">Errors and failures</option>
          </SelectField>
          <SelectField
            aria-label="Sort requests"
            value={filter.sort}
            onChange={(event) =>
              change({ sort: event.target.value === 'slowest' ? 'slowest' : 'chronological' })
            }
          >
            <option value="chronological">Oldest first</option>
            <option value="slowest">Slowest first</option>
          </SelectField>
        </>
      }
      actions={
        <>
          <PauseButton paused={pause.paused} onToggle={pause.toggle} />
          <ClearButton label="Clear requests" disabled={!canClear} onClick={clear} />
        </>
      }
    />
  );
}

function NetworkEmpty({
  filtered,
  paused,
  reset,
}: {
  filtered: boolean;
  paused: boolean;
  reset: () => void;
}): React.JSX.Element {
  if (filtered)
    return (
      <EmptyState
        icon="search"
        title="No matching requests"
        actions={<Button onClick={reset}>Clear search and filters</Button>}
      >
        Nothing in this view matches the search or the status filter.
      </EmptyState>
    );
  return (
    <EmptyState icon="network" title="No requests yet">
      {paused
        ? 'Capture is paused. Press the play button to see new requests.'
        : 'Requests the app makes show up here as they happen.'}
    </EmptyState>
  );
}
function NetworkTable({
  rows,
  selectedId,
  select,
  detail,
}: {
  rows: NetworkRow[];
  selectedId: string;
  select: (id: string) => void;
  detail: (() => React.JSX.Element) | undefined;
}): React.JSX.Element {
  return (
    <DataTable
      caption="Network requests"
      headers={['Method', 'URL', 'Status', 'Duration']}
      layout="request"
    >
      {rows.map((row) => {
        const event = row.start ?? row.latest;
        return (
          <Fragment key={row.id}>
            <SelectableTableRow selected={selectedId === row.id}>
              <td>
                <span className={'ui-tone ui-tone--' + methodTone(event.method)}>
                  {event.method}
                </span>
              </td>
              <td className="ui-table-action-cell">
                <TableAction
                  data-inspection-key={row.id}
                  selected={selectedId === row.id}
                  aria-label={event.method + ' ' + event.url}
                  onClick={() => select(row.id)}
                >
                  <span className="code ui-truncate" title={event.url}>
                    {event.url}
                  </span>
                </TableAction>
              </td>
              <td>
                <span className={'ui-tone ui-tone--' + statusTone(row)}>{row.status}</span>
              </td>
              <td>
                {row.end?.durationMs === undefined
                  ? 'Unavailable'
                  : row.end.durationMs.toFixed(1) + ' ms'}
              </td>
            </SelectableTableRow>
            {detail && selectedId === row.id && (
              <InlineDetailRow colSpan={4} close={() => select(row.id)}>
                {detail()}
              </InlineDetailRow>
            )}
          </Fragment>
        );
      })}
      {!rows.length && (
        <tr>
          <td colSpan={4}>No requests match the filter.</td>
        </tr>
      )}
    </DataTable>
  );
}
