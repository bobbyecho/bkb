import { useState } from 'react';
import { changeSummary, stateStoreRows } from '@bkb/protocol';
import type { LogEvent, StoreUpdateRow, Target } from '@bkb/protocol';
import { ZustandDetail } from './ZustandDetail';
import { Button } from './ui/Button';
import { SelectField } from './ui/Fields';
import { EmptyState } from './ui/EmptyState';
import { DetailUnavailable } from './ui/DetailPanel';
import { DataTable, SelectableTableRow, TableAction } from './ui/DataTable';
import { DroppedNote } from './DroppedNote';
import { InspectionPane } from './ui/InspectionPane';
import { ClearButton, Toolbar } from './ui/Toolbar';
import { FollowTail } from './ui/FollowTail';
import { formatUpdateTime, matchesUpdate } from './store-update-rows';

interface Filter {
  query: string;
  store: string;
}

export function Zustand({
  target,
  events,
  clear,
  dropped,
}: {
  target: Target | undefined;
  events: LogEvent[];
  clear: () => void;
  dropped: number;
}): React.JSX.Element {
  const [filter, setFilter] = useState<Filter>({ query: '', store: 'all' });
  const [selectedId, select] = useState('');
  const all = target ? stateStoreRows(events, target) : [];
  const stores = [...new Set(all.map((row) => row.update.storeId))];
  const rows = all.filter(
    (row) =>
      (filter.store === 'all' || row.update.storeId === filter.store) &&
      matchesUpdate(row.update, filter.query),
  );
  const selected = rows.find((row) => row.id === selectedId);
  const change = (next: Partial<Filter>): void => {
    setFilter((previous) => ({ ...previous, ...next }));
    select('');
  };
  return (
    <section className="ui-tool-view zustand-view" aria-label="Zustand">
      <DroppedNote count={dropped} what="store updates" />
      <ZustandToolbar
        filter={filter}
        change={change}
        stores={stores}
        canClear={!!target && !!all.length}
        clear={() => {
          select('');
          clear();
        }}
      />
      {!target || !rows.length ? (
        <ZustandEmpty filtered={!!all.length} reset={() => change({ query: '', store: 'all' })} />
      ) : (
        <InspectionPane
          scope={'zustand:' + target.id + ':' + target.runtimeInstanceId}
          label="Zustand"
          selectedId={selected?.id ?? ''}
          close={() => select('')}
          list={
            <>
              <UpdateTable rows={rows} selectedId={selectedId} select={select} />
              <FollowTail count={rows.length} />
            </>
          }
          detail={(controls) =>
            selected ? (
              <ZustandDetail row={selected} target={target} controls={controls} />
            ) : (
              <DetailUnavailable
                label="Store update"
                message="This update is no longer retained."
                controls={controls}
              />
            )
          }
        />
      )}
    </section>
  );
}

function ZustandToolbar({
  filter,
  change,
  stores,
  canClear,
  clear,
}: {
  filter: Filter;
  change: (next: Partial<Filter>) => void;
  stores: string[];
  canClear: boolean;
  clear: () => void;
}): React.JSX.Element {
  return (
    <Toolbar
      search={{
        value: filter.query,
        onChange: (query) => change({ query }),
        label: 'Search store updates',
        title: 'Filter by store, action or path',
      }}
      selectCount={1}
      selects={
        <SelectField
          aria-label="Store"
          value={filter.store}
          onChange={(event) => change({ store: event.target.value })}
        >
          <option value="all">All stores</option>
          {stores.map((storeId) => (
            <option key={storeId} value={storeId}>
              {storeId}
            </option>
          ))}
        </SelectField>
      }
      actions={<ClearButton label="Clear updates" disabled={!canClear} onClick={clear} />}
    />
  );
}

function ZustandEmpty({
  filtered,
  reset,
}: {
  filtered: boolean;
  reset: () => void;
}): React.JSX.Element {
  if (filtered)
    return (
      <EmptyState
        icon="search"
        title="No matching updates"
        actions={<Button onClick={reset}>Clear search and filters</Button>}
      >
        Nothing in this view matches the search or the store.
      </EmptyState>
    );
  return (
    <EmptyState icon="storage" title="No store updates yet">
      Use the app and every Zustand store update shows up here, with the action that made it.
    </EmptyState>
  );
}

function UpdateTable({
  rows,
  selectedId,
  select,
}: {
  rows: StoreUpdateRow[];
  selectedId: string;
  select: (id: string) => void;
}): React.JSX.Element {
  return (
    <DataTable
      caption="Store updates"
      headers={['Time', 'Store', 'Action', 'Change']}
      layout="timeline"
    >
      {rows.map((row) => (
        <SelectableTableRow key={row.id} selected={selectedId === row.id}>
          <td className="code">{formatUpdateTime(row.timestamp)}</td>
          <td className="ui-table-action-cell">
            <TableAction
              data-inspection-key={row.id}
              selected={selectedId === row.id}
              onClick={() => select(row.id)}
            >
              <span className="code">{row.update.store}</span>
            </TableAction>
          </td>
          <td className="code">
            {row.update.action}
            {row.count > 1 ? ' ×' + row.count : ''}
          </td>
          <td className="code">{changeSummary(row.update) || 'No readable change'}</td>
        </SelectableTableRow>
      ))}
    </DataTable>
  );
}
