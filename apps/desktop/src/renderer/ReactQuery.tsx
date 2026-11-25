import { useState } from 'react';
import { describeCacheEvent, queryCacheView } from '@bkb/protocol';
import type { LogEvent, QueryEntry, Target, TimelineEntry } from '@bkb/protocol';
import { ReactQueryDetail } from './ReactQueryDetail';
import { Button } from './ui/Button';
import { SelectField } from './ui/Fields';
import { EmptyState } from './ui/EmptyState';
import { DetailUnavailable } from './ui/DetailPanel';
import { DataTable, SelectableTableRow, TableAction } from './ui/DataTable';
import type { DetailControls } from './ui/InspectionPane';
import { InspectionPane } from './ui/InspectionPane';
import { SegmentedControl } from './ui/SegmentedControl';
import { StatusBadge } from './ui/StatusBadge';
import { ClearButton, Toolbar } from './ui/Toolbar';
import { FollowTail } from './ui/FollowTail';
import { STATUS_LABEL } from './query-actions';
import { sendQueryCommand } from './plugin-requests';
import { formatUpdateTime } from './store-update-rows';
import { applyFilters, NO_FILTER, subjectWithClient } from './query-filter';
import type { QueryFilter } from './query-filter';
import { DroppedNote } from './DroppedNote';

type View = 'queries' | 'timeline';

// Clearing history also clears the rows that describe the cache, so the app is asked to send
// them again.
async function clearAndResync(
  target: Target | undefined,
  clientIds: string[],
  clear: () => Promise<void>,
): Promise<void> {
  await clear();
  if (!target) return;
  await Promise.all(
    clientIds.map((clientId) =>
      sendQueryCommand(target, { operation: 'resync', clientId }).catch(() => undefined),
    ),
  );
}

export function ReactQuery({
  target,
  events,
  clear,
  dropped,
}: {
  target: Target | undefined;
  events: LogEvent[];
  clear: () => Promise<void>;
  dropped: number;
}): React.JSX.Element {
  const [view, setView] = useState<View>('queries');
  const [filter, setFilter] = useState<QueryFilter>(NO_FILTER);
  const [selectedId, select] = useState('');
  const model = target ? queryCacheView(events, target) : undefined;
  const { queries, timeline } = applyFilters(model, filter);
  const selected = model?.queries.find((entry) => entry.id === selectedId);
  const change = (next: Partial<QueryFilter>): void => {
    setFilter((previous) => ({ ...previous, ...next }));
    select('');
  };
  const clearAll = async (): Promise<void> => {
    select('');
    await clearAndResync(target, model?.clientIds ?? [], clear);
  };
  const clientIds = model?.clientIds ?? [];
  const showClient = clientIds.length > 1;
  const empty = !target || (view === 'queries' ? !queries.length : !timeline.length);
  return (
    <section className="ui-tool-view react-query-view" aria-label="React Query">
      <DroppedNote count={dropped} what="query cache events" />
      <QueryToolbar
        view={view}
        clientIds={clientIds}
        setView={(next) => {
          setView(next);
          select('');
        }}
        filter={filter}
        change={change}
        canClear={!!target && !!model?.timeline.length}
        clear={() => void clearAll()}
      />
      {empty ? (
        <QueryEmpty
          view={view}
          filtered={view === 'queries' ? !!model?.queries.length : !!model?.timeline.length}
          reset={() => change(NO_FILTER)}
        />
      ) : (
        <InspectionPane
          scope={'react-query:' + target.id + ':' + target.runtimeInstanceId}
          label="React Query"
          selectedId={selected?.id ?? ''}
          close={() => select('')}
          list={
            <QueryList
              view={view}
              queries={queries}
              timeline={timeline}
              model={model}
              showClient={showClient}
              selectedId={selectedId}
              select={select}
            />
          }
          detail={(controls) => queryPaneDetail(selected, model, target, controls)}
        />
      )}
    </section>
  );
}

function QueryList({
  view,
  queries,
  timeline,
  model,
  showClient,
  selectedId,
  select,
}: {
  view: View;
  queries: QueryEntry[];
  timeline: TimelineEntry[];
  model: ReturnType<typeof queryCacheView> | undefined;
  showClient: boolean;
  selectedId: string;
  select: (id: string) => void;
}): React.JSX.Element {
  return (
    <>
      {view === 'queries' ? (
        <QueryTable
          rows={queries}
          showClient={showClient}
          selectedId={selectedId}
          select={select}
        />
      ) : (
        <TimelineTable
          rows={timeline}
          model={model}
          showClient={showClient}
          selectedId={selectedId}
          select={select}
        />
      )}
      <FollowTail count={view === 'timeline' ? timeline.length : 0} active={view === 'timeline'} />
    </>
  );
}

function QueryToolbar({
  view,
  clientIds,
  setView,
  filter,
  change,
  canClear,
  clear,
}: {
  view: View;
  clientIds: string[];
  setView: (view: View) => void;
  filter: QueryFilter;
  change: (next: Partial<QueryFilter>) => void;
  canClear: boolean;
  clear: () => void;
}): React.JSX.Element {
  return (
    <Toolbar
      search={{
        value: filter.query,
        onChange: (query) => change({ query }),
        label: 'Search queries',
        title: view === 'queries' ? 'Filter by query key' : 'Filter the timeline',
      }}
      selectCount={selectCount(view, clientIds)}
      selects={
        <>
          {view === 'queries' && <StatusFilter value={filter.status} change={change} />}
          {clientIds.length > 1 && (
            <ClientFilter value={filter.client} clientIds={clientIds} change={change} />
          )}
        </>
      }
      actions={
        <>
          <SegmentedControl
            label="React Query view"
            size="default"
            value={view}
            onChange={setView}
            options={[
              { value: 'queries', label: 'Queries' },
              { value: 'timeline', label: 'Timeline' },
            ]}
          />
          <ClearButton label="Clear history" disabled={!canClear} onClick={clear} />
        </>
      }
    />
  );
}

function selectCount(view: View, clientIds: string[]): number {
  return (view === 'queries' ? 1 : 0) + (clientIds.length > 1 ? 1 : 0);
}

function ClientFilter({
  value,
  clientIds,
  change,
}: {
  value: string;
  clientIds: string[];
  change: (next: Partial<QueryFilter>) => void;
}): React.JSX.Element {
  return (
    <SelectField
      aria-label="Query client"
      value={value}
      onChange={(event) => change({ client: event.target.value })}
    >
      <option value="all">All clients</option>
      {clientIds.map((clientId) => (
        <option key={clientId} value={clientId}>
          {clientId}
        </option>
      ))}
    </SelectField>
  );
}

function StatusFilter({
  value,
  change,
}: {
  value: string;
  change: (next: Partial<QueryFilter>) => void;
}): React.JSX.Element {
  return (
    <SelectField
      aria-label="Query status"
      value={value}
      onChange={(event) => change({ status: event.target.value })}
    >
      <option value="all">All statuses</option>
      {Object.entries(STATUS_LABEL).map(([status, label]) => (
        <option key={status} value={status}>
          {label}
        </option>
      ))}
    </SelectField>
  );
}

function QueryEmpty({
  view,
  filtered,
  reset,
}: {
  view: View;
  filtered: boolean;
  reset: () => void;
}): React.JSX.Element {
  if (filtered)
    return (
      <EmptyState
        icon="search"
        title={view === 'queries' ? 'No matching queries' : 'Nothing matches'}
        actions={<Button onClick={reset}>Clear search and filters</Button>}
      >
        Nothing in this view matches the search or the filters.
      </EmptyState>
    );
  return (
    <EmptyState icon="storage" title={view === 'queries' ? 'No queries yet' : 'No history yet'}>
      {view === 'queries'
        ? 'Queries the app makes show up here with their status.'
        : 'Fetches, invalidations, mutations and refetch requests show up here as they happen.'}
    </EmptyState>
  );
}

function QueryTable({
  rows,
  showClient,
  selectedId,
  select,
}: {
  rows: QueryEntry[];
  showClient: boolean;
  selectedId: string;
  select: (id: string) => void;
}): React.JSX.Element {
  return (
    <DataTable
      caption="Queries"
      headers={
        showClient
          ? ['Query', 'Client', 'Status', 'Observers', 'Updated']
          : ['Query', 'Status', 'Observers', 'Updated']
      }
    >
      {rows.map((entry) => (
        <SelectableTableRow key={entry.id} selected={selectedId === entry.id}>
          <td className="ui-table-action-cell">
            <TableAction
              data-inspection-key={entry.id}
              selected={selectedId === entry.id}
              onClick={() => select(entry.id)}
            >
              <span className="code path">{entry.row.key}</span>
            </TableAction>
          </td>
          {showClient && <td className="code">{entry.row.clientId}</td>}
          <td>
            <StatusBadge tone={entry.row.status === 'error' ? 'danger' : 'neutral'}>
              {STATUS_LABEL[entry.row.status]}
            </StatusBadge>
          </td>
          <td>{entry.row.observers}</td>
          <td className="code">
            {entry.row.updatedAt === null ? 'Never' : formatUpdateTime(entry.row.updatedAt)}
          </td>
        </SelectableTableRow>
      ))}
    </DataTable>
  );
}

function TimelineTable({
  rows,
  model,
  showClient,
  selectedId,
  select,
}: {
  rows: TimelineEntry[];
  showClient: boolean;
  model: ReturnType<typeof queryCacheView> | undefined;
  selectedId: string;
  select: (id: string) => void;
}): React.JSX.Element {
  const queryEntryFor = (entry: TimelineEntry): QueryEntry | undefined =>
    entry.event.kind === 'query' || entry.event.kind === 'request'
      ? model?.queries.find(
          (candidate) =>
            candidate.row.clientId === entry.event.clientId &&
            candidate.row.queryId ===
              (entry.event.kind === 'query' || entry.event.kind === 'request'
                ? entry.event.queryId
                : ''),
        )
      : undefined;
  return (
    <DataTable
      caption="React Query timeline"
      headers={['Time', 'Kind', 'Subject', 'Event']}
      layout="timeline"
    >
      {rows.map((entry) => {
        const text = describeCacheEvent(entry.event);
        const query = queryEntryFor(entry);
        const subject = subjectWithClient(text.subject, entry.event.clientId, showClient);
        return (
          <SelectableTableRow key={entry.id} selected={!!query && selectedId === query.id}>
            <td className="code">{formatUpdateTime(entry.timestamp)}</td>
            <td>{text.kind}</td>
            <td className="ui-table-action-cell">
              {query ? (
                <TableAction
                  data-inspection-key={query.id}
                  selected={selectedId === query.id}
                  onClick={() => select(query.id)}
                >
                  <span className="code path">{subject}</span>
                </TableAction>
              ) : (
                <span className="code path">{subject}</span>
              )}
            </td>
            <td className="code">{text.text}</td>
          </SelectableTableRow>
        );
      })}
    </DataTable>
  );
}

function queryPaneDetail(
  selected: QueryEntry | undefined,
  model: ReturnType<typeof queryCacheView> | undefined,
  target: Target,
  controls: DetailControls,
): React.JSX.Element {
  if (!selected || !model)
    return (
      <DetailUnavailable
        label="Query"
        message="This query is no longer in the cache."
        controls={controls}
      />
    );
  return (
    <ReactQueryDetail
      entry={selected}
      target={target}
      timeline={model.timeline}
      controls={controls}
    />
  );
}
