import { useState } from 'react';
import { renderRows, renderCauseLabel } from '@bkb/protocol';
import type { AgentSnapshot, RenderSession, RenderRow, Target } from '@bkb/protocol';
import { RenderControls } from './RenderControls';
import { RenderDetail } from './RenderDetail';
import { useRenders } from './use-renders';
import type { DetailControls } from './ui/InspectionPane';
import { InspectionPane } from './ui/InspectionPane';
import { DetailUnavailable } from './ui/DetailPanel';
import { DataTable, SelectableTableRow, TableAction } from './ui/DataTable';
import { Field, TextField, SelectField } from './ui/Fields';
import { Button } from './ui/Button';
import { ActionGroup, FieldGrid, PanelSection } from './ui/Layout';
export function ReRenders({
  target,
  session,
  events,
  run,
  clear,
}: {
  target: Target | undefined;
  session: RenderSession | undefined;
  events: AgentSnapshot['events'];
  run: (operation: () => Promise<AgentSnapshot | null>) => Promise<void>;
  clear: () => void;
}): React.JSX.Element {
  const controller = useRenders(target, session, run);
  const [query, setQuery] = useState(''),
    [status, setStatus] = useState('all'),
    [selectedId, select] = useState(''),
    [page, setPage] = useState(0);
  const rows = target ? renderRows(events, target, session?.baselineId ?? null) : [];
  const filtered = rows.filter(
    (row) =>
      (row.latest.displayName + ' ' + row.id).toLowerCase().includes(query.toLowerCase()) &&
      (status === 'all' || (status === 'mounted' ? !row.unmounted : row.unmounted)),
  );
  const selected = filtered.find((row) => row.id === selectedId),
    lastPage = Math.max(0, Math.ceil(filtered.length / 50) - 1),
    currentPage = Math.min(page, lastPage);
  return (
    <section className="renders-view">
      <RenderControls
        target={target}
        session={session}
        controller={controller}
        clear={() => {
          select('');
          clear();
        }}
      />
      {session && (
        <>
          <RenderFilters
            query={query}
            status={status}
            change={(nextQuery, nextStatus) => {
              setQuery(nextQuery);
              setStatus(nextStatus);
              setPage(0);
              select('');
            }}
            count={filtered.length}
          />
          <InspectionPane
            scope={'renders:' + target?.id + ':' + session.baselineId}
            label="Re-renders"
            selectedId={selected?.id ?? ''}
            close={() => select('')}
            list={
              <>
                <RenderTable
                  rows={filtered.slice(currentPage * 50, currentPage * 50 + 50)}
                  selectedId={selectedId}
                  select={select}
                />
                <RenderPages page={currentPage} lastPage={lastPage} change={setPage} />
              </>
            }
            detail={(controls) => renderPaneDetail(selected, target, controls)}
          />
        </>
      )}
    </section>
  );
}
function RenderFilters({
  query,
  status,
  change,
  count,
}: {
  query: string;
  status: string;
  change: (query: string, status: string) => void;
  count: number;
}): React.JSX.Element {
  return (
    <PanelSection>
      <FieldGrid>
        <Field>
          Filter components
          <TextField
            aria-label="Filter components"
            value={query}
            onChange={(event) => change(event.target.value, status)}
          />
        </Field>
        <Field>
          Component status
          <SelectField
            aria-label="Component status"
            value={status}
            onChange={(event) => change(query, event.target.value)}
          >
            <option value="all">All retained instances</option>
            <option value="mounted">No unmount retained</option>
            <option value="unmounted">Unmounted</option>
          </SelectField>
        </Field>
      </FieldGrid>
      <p>{count} instances · Sorted by re-render count, highest first.</p>
    </PanelSection>
  );
}
function RenderPages({
  page,
  lastPage,
  change,
}: {
  page: number;
  lastPage: number;
  change: (page: number) => void;
}): React.JSX.Element {
  return (
    <PanelSection>
      <ActionGroup>
        <Button disabled={page === 0} onClick={() => change(page - 1)}>
          Previous page
        </Button>
        <span>
          Page {page + 1} of {lastPage + 1}
        </span>
        <Button disabled={page === lastPage} onClick={() => change(page + 1)}>
          Next page
        </Button>
      </ActionGroup>
    </PanelSection>
  );
}
function RenderTable({
  rows,
  selectedId,
  select,
}: {
  rows: RenderRow[];
  selectedId: string;
  select: (id: string) => void;
}): React.JSX.Element {
  return (
    <DataTable
      caption="Component re-renders"
      headers={['Component / instance', 'Re-renders', 'Mounts', 'Latest cause']}
    >
      {rows.map((row) => (
        <SelectableTableRow key={row.id} selected={selectedId === row.id}>
          <td className="ui-table-action-cell">
            <TableAction
              selected={selectedId === row.id}
              data-inspection-key={row.id}
              onClick={() => select(row.id)}
            >
              <span>{row.latest.displayName}</span>
              <span className="code path">{row.id}</span>
              {row.unmounted && <span>Unmounted</span>}
            </TableAction>
          </td>
          <td>{row.latest.renderCount}</td>
          <td>{row.latest.mountCount}</td>
          <td>{renderCauseLabel(row.latest)}</td>
        </SelectableTableRow>
      ))}
      {!rows.length && (
        <tr>
          <td colSpan={4}>
            No retained components match this baseline and filter. Start tracking, then update the
            application.
          </td>
        </tr>
      )}
    </DataTable>
  );
}

function renderPaneDetail(
  selected: RenderRow | undefined,
  target: Target | undefined,
  controls: DetailControls,
): React.JSX.Element {
  if (!selected || !target)
    return (
      <DetailUnavailable
        label="Component"
        message="This component is no longer retained."
        controls={controls}
      />
    );
  return <RenderDetail key={selected.id} row={selected} target={target} controls={controls} />;
}
