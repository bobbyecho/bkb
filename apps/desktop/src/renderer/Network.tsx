import { useState } from 'react';
import { networkRows } from '@bkb/protocol';
import type { LogEvent, Target, NetworkRow, NetworkCoverage } from '@bkb/protocol';
import { NetworkDetail } from './NetworkDetail';
import { Button } from './ui/Button';
import { SelectField } from './ui/Fields';
import { EmptyState } from './ui/EmptyState';
import { Icon } from './ui/Icon';
import { InfoPopover } from './ui/InfoPopover';
import { DataTable, TableAction } from './ui/DataTable';
import { InspectionPane } from './ui/InspectionPane';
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
    <section className="network-view" aria-label="Network">
      <NetworkToolbar
        filter={filter}
        change={change}
        coverage={result.coverage}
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
        <InspectionPane
          scope={'network:' + target.id + ':' + target.runtimeInstanceId}
          label="Network"
          selectedId={selected?.id ?? ''}
          close={() => select('')}
          list={
            <>
              <NetworkTable rows={rows} selectedId={selectedId} select={select} />
              <FollowTail count={rows.length} active={filter.sort === 'chronological'} />
            </>
          }
          detail={selected ? <NetworkDetail row={selected} /> : null}
        />
      )}
    </section>
  );
}

function NetworkToolbar({
  filter,
  change,
  coverage,
  pause,
  canClear,
  clear,
}: {
  pause: CapturePause;
  filter: NetworkFilter;
  change: (next: Partial<NetworkFilter>) => void;
  coverage: NetworkCoverage | undefined;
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
          <NetworkCoverageDetails coverage={coverage} />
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
}: {
  rows: NetworkRow[];
  selectedId: string;
  select: (id: string) => void;
}): React.JSX.Element {
  return (
    <DataTable caption="Network requests" headers={['Request', 'Status', 'Duration', 'Transport']}>
      {rows.map((row) => {
        const event = row.start ?? row.latest;
        return (
          <tr key={row.id} data-selected={selectedId === row.id}>
            <td className="ui-table-action-cell">
              <TableAction
                data-inspection-key={row.id}
                selected={selectedId === row.id}
                onClick={() => select(row.id)}
              >
                <span className="code path">
                  {event.method} {event.url}
                </span>
              </TableAction>
            </td>
            <td>{row.status}</td>
            <td>
              {row.end?.durationMs === undefined
                ? 'Unavailable'
                : row.end.durationMs.toFixed(1) + ' ms'}
            </td>
            <td>{event.transport}</td>
          </tr>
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
function NetworkCoverageDetails({
  coverage,
}: {
  coverage: NetworkCoverage | undefined;
}): React.JSX.Element {
  return (
    <InfoPopover title="Network coverage" label={<Icon name="info" />}>
      {coverage ? (
        <DataTable
          caption="Network API coverage"
          headers={['API', 'Status', 'Scope']}
          layout="details"
        >
          {coverage.apis.map((api) => (
            <tr key={api.api}>
              <th scope="row">{api.api}</th>
              <td>{api.status}</td>
              <td>{api.reason}</td>
            </tr>
          ))}
        </DataTable>
      ) : (
        <p>Coverage not reported by this runtime. Events alone do not prove all API coverage.</p>
      )}
      <p>
        Headers are bounded and credential fields are redacted. Body previews are limited to 2 KiB.
        Fetch finishes at headers. Stream and binary bodies are omitted.
      </p>
    </InfoPopover>
  );
}
