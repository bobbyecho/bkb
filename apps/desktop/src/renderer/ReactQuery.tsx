import { useEffect, useRef, useState } from 'react';
import { describeCacheEvent, queryCacheView } from '@bkb/protocol';
import type { LogEvent, QueryEntry, Target, TimelineEntry } from '@bkb/protocol';
import { ReactQueryDetail } from './ReactQueryDetail';
import { Button } from './ui/Button';
import { SelectField } from './ui/Fields';
import { EmptyState } from './ui/EmptyState';
import { DataTable, TableAction } from './ui/DataTable';
import { InspectionPane } from './ui/InspectionPane';
import { SegmentedControl } from './ui/SegmentedControl';
import { StatusBadge } from './ui/StatusBadge';
import { ClearButton, PauseButton, Toolbar } from './ui/Toolbar';
import type { CapturePause } from './use-capture-pause';
import { FollowTail } from './ui/FollowTail';
import { STATUS_LABEL } from './query-actions';
import { sendQueryCommand } from './plugin-requests';
import { formatUpdateTime } from './store-update-rows';

type View = 'queries' | 'timeline';

interface Filter {
  query: string;
  status: string;
}

function matches(entry: QueryEntry, filter: Filter): boolean {
  return (
    (filter.status === 'all' || entry.row.status === filter.status) &&
    entry.row.key.toLowerCase().includes(filter.query.trim().toLowerCase())
  );
}

function applyFilters(
  model: ReturnType<typeof queryCacheView> | undefined,
  filter: Filter,
): { queries: QueryEntry[]; timeline: TimelineEntry[] } {
  return {
    queries: (model?.queries ?? []).filter((entry) => matches(entry, filter)),
    timeline: (model?.timeline ?? []).filter((entry) => timelineMatches(entry, filter.query)),
  };
}

function timelineMatches(entry: TimelineEntry, query: string): boolean {
  const text = describeCacheEvent(entry.event);
  return (text.subject + ' ' + text.text + ' ' + text.kind)
    .toLowerCase()
    .includes(query.trim().toLowerCase());
}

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

// Rows that arrive while capture is paused are dropped, so when it resumes the app is asked to
// send the cache again.
function useResyncOnResume(paused: boolean, target: Target | undefined, clientIds: string[]): void {
  const wasPaused = useRef(paused);
  const clients = useRef(clientIds);
  clients.current = clientIds;
  useEffect(() => {
    if (wasPaused.current && !paused && target)
      for (const clientId of clients.current)
        void sendQueryCommand(target, { operation: 'resync', clientId }).catch(() => undefined);
    wasPaused.current = paused;
  }, [paused, target]);
}

export function ReactQuery({
  target,
  events,
  pause,
  clear,
}: {
  target: Target | undefined;
  events: LogEvent[];
  pause: CapturePause;
  clear: () => Promise<void>;
}): React.JSX.Element {
  const [view, setView] = useState<View>('queries');
  const [filter, setFilter] = useState<Filter>({ query: '', status: 'all' });
  const [selectedId, select] = useState('');
  const model = target ? queryCacheView(events, target) : undefined;
  const { queries, timeline } = applyFilters(model, filter);
  const selected = model?.queries.find((entry) => entry.id === selectedId);
  useResyncOnResume(pause.paused, target, model?.clientIds ?? []);
  const change = (next: Partial<Filter>): void => {
    setFilter((previous) => ({ ...previous, ...next }));
    select('');
  };
  const clearAll = async (): Promise<void> => {
    select('');
    await clearAndResync(target, model?.clientIds ?? [], clear);
  };
  const empty = !target || (view === 'queries' ? !queries.length : !timeline.length);
  return (
    <section className="react-query-view" aria-label="React Query">
      <QueryToolbar
        view={view}
        setView={(next) => {
          setView(next);
          select('');
        }}
        filter={filter}
        change={change}
        pause={pause}
        canClear={!!target && !!model?.timeline.length}
        clear={() => void clearAll()}
      />
      {empty ? (
        <QueryEmpty
          view={view}
          paused={pause.paused}
          filtered={view === 'queries' ? !!model?.queries.length : !!model?.timeline.length}
          reset={() => change({ query: '', status: 'all' })}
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
              selectedId={selectedId}
              select={select}
            />
          }
          detail={
            selected && model ? (
              <ReactQueryDetail entry={selected} target={target} timeline={model.timeline} />
            ) : null
          }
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
  selectedId,
  select,
}: {
  view: View;
  queries: QueryEntry[];
  timeline: TimelineEntry[];
  model: ReturnType<typeof queryCacheView> | undefined;
  selectedId: string;
  select: (id: string) => void;
}): React.JSX.Element {
  return (
    <>
      {view === 'queries' ? (
        <QueryTable rows={queries} selectedId={selectedId} select={select} />
      ) : (
        <TimelineTable rows={timeline} model={model} selectedId={selectedId} select={select} />
      )}
      <FollowTail count={view === 'timeline' ? timeline.length : 0} active={view === 'timeline'} />
    </>
  );
}

function QueryToolbar({
  view,
  setView,
  filter,
  change,
  pause,
  canClear,
  clear,
}: {
  view: View;
  setView: (view: View) => void;
  filter: Filter;
  change: (next: Partial<Filter>) => void;
  pause: CapturePause;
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
      selectCount={view === 'queries' ? 1 : 0}
      selects={view === 'queries' && <StatusFilter value={filter.status} change={change} />}
      actions={
        <>
          <SegmentedControl
            label="React Query view"
            value={view}
            onChange={setView}
            options={[
              { value: 'queries', label: 'Queries' },
              { value: 'timeline', label: 'Timeline' },
            ]}
          />
          <PauseButton paused={pause.paused} onToggle={pause.toggle} />
          <ClearButton label="Clear history" disabled={!canClear} onClick={clear} />
        </>
      }
    />
  );
}

function StatusFilter({
  value,
  change,
}: {
  value: string;
  change: (next: Partial<Filter>) => void;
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
  paused,
  filtered,
  reset,
}: {
  view: View;
  paused: boolean;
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
        Nothing in this view matches the search or the status.
      </EmptyState>
    );
  return (
    <EmptyState icon="storage" title={view === 'queries' ? 'No queries yet' : 'No history yet'}>
      {paused
        ? 'Capture is paused. Press the play button to see new activity.'
        : view === 'queries'
          ? 'Queries the app makes show up here with their status.'
          : 'Fetches, invalidations, mutations and refetch requests show up here as they happen.'}
    </EmptyState>
  );
}

function QueryTable({
  rows,
  selectedId,
  select,
}: {
  rows: QueryEntry[];
  selectedId: string;
  select: (id: string) => void;
}): React.JSX.Element {
  return (
    <DataTable caption="Queries" headers={['Query', 'Status', 'Observers', 'Updated']}>
      {rows.map((entry) => (
        <tr key={entry.id} data-selected={selectedId === entry.id}>
          <td className="ui-table-action-cell">
            <TableAction
              data-inspection-key={entry.id}
              selected={selectedId === entry.id}
              onClick={() => select(entry.id)}
            >
              <span className="code path">{entry.row.key}</span>
            </TableAction>
          </td>
          <td>
            <StatusBadge tone={entry.row.status === 'error' ? 'danger' : 'neutral'}>
              {STATUS_LABEL[entry.row.status]}
            </StatusBadge>
          </td>
          <td>{entry.row.observers}</td>
          <td className="code">
            {entry.row.updatedAt === null ? 'Never' : formatUpdateTime(entry.row.updatedAt)}
          </td>
        </tr>
      ))}
    </DataTable>
  );
}

function TimelineTable({
  rows,
  model,
  selectedId,
  select,
}: {
  rows: TimelineEntry[];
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
        return (
          <tr key={entry.id} data-selected={!!query && selectedId === query.id}>
            <td className="code">{formatUpdateTime(entry.timestamp)}</td>
            <td>{text.kind}</td>
            <td className="ui-table-action-cell">
              {query ? (
                <TableAction
                  data-inspection-key={query.id}
                  selected={selectedId === query.id}
                  onClick={() => select(query.id)}
                >
                  <span className="code path">{text.subject}</span>
                </TableAction>
              ) : (
                <span className="code path">{text.subject}</span>
              )}
            </td>
            <td className="code">{text.text}</td>
          </tr>
        );
      })}
    </DataTable>
  );
}
