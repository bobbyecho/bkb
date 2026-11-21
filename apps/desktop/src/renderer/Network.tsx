import { useState } from 'react';
import { networkRows } from '@bkb/protocol';
import type { LogEvent, Target, NetworkRow, NetworkCoverage } from '@bkb/protocol';
import { NetworkDetail } from './NetworkDetail';
import { Button } from './ui/Button';
import { Field, TextField, SelectField } from './ui/Fields';
import { PanelHeader, PanelSection, FieldGrid, ActionGroup, Disclosure } from './ui/Layout';
import { DataTable, TableAction } from './ui/DataTable';
import { InspectionPane } from './ui/InspectionPane';

export function Network({
  target,
  events,
  clear,
}: {
  target: Target | undefined;
  events: LogEvent[];
  clear: () => void;
}): React.JSX.Element {
  const [frozen, setFrozen] = useState<LogEvent[] | null>(null);
  const [query, setQuery] = useState('');
  const [errorsOnly, setErrorsOnly] = useState('all');
  const [sort, setSort] = useState('newest');
  const [selectedId, select] = useState('');
  const result = target ? networkRows(frozen ?? events, target) : { rows: [] };
  const rows = result.rows.filter((row) => {
    const event = row.start ?? row.latest;
    return (
      (event.method + ' ' + event.url).toLowerCase().includes(query.toLowerCase()) &&
      (errorsOnly === 'all' ||
        (row.end && (row.end.outcome !== 'response' || (row.end.status ?? 0) >= 400)))
    );
  });
  if (sort === 'slowest')
    rows.sort((a, b) => (b.end?.durationMs ?? -1) - (a.end?.durationMs ?? -1));
  const selected = rows.find((row) => row.id === selectedId);
  return (
    <section className="network-view">
      <PanelHeader>
        <div>
          <h1>Network</h1>
          <p>HTTP requests in the selected app runtime</p>
        </div>
        <ActionGroup>
          <Button disabled={!target} onClick={() => setFrozen(frozen ? null : events)}>
            {frozen ? 'Resume view' : 'Pause view'}
          </Button>
          <Button
            variant="danger"
            disabled={!target || !result.rows.length}
            onClick={() => {
              select('');
              setFrozen(null);
              clear();
            }}
          >
            Clear network history
          </Button>
        </ActionGroup>
      </PanelHeader>
      <NetworkContent
        target={target}
        frozen={frozen !== null}
        result={result}
        rows={rows}
        selected={selected}
        selectedId={selectedId}
        select={select}
        filters={
          <NetworkFilters
            query={query}
            setQuery={setQuery}
            errorsOnly={errorsOnly}
            setErrorsOnly={setErrorsOnly}
            sort={sort}
            setSort={setSort}
            select={select}
          />
        }
      />
    </section>
  );
}
function NetworkContent({
  target,
  frozen,
  result,
  rows,
  selected,
  selectedId,
  select,
  filters,
}: {
  target: Target | undefined;
  frozen: boolean;
  result: ReturnType<typeof networkRows>;
  rows: NetworkRow[];
  selected: NetworkRow | undefined;
  selectedId: string;
  select: (id: string) => void;
  filters: React.ReactNode;
}): React.JSX.Element {
  return (
    <>
      {!target ? (
        <PanelSection>
          <h2>Select one app / runtime</h2>
          <p>
            Choose an exact project, Metro, device and runtime. All-runtime views are reserved for
            logs.
          </p>
        </PanelSection>
      ) : (
        <>
          <PanelSection>
            <p role="status">
              {target.status === 'disconnected'
                ? 'Runtime disconnected. Retained history is read-only.'
                : frozen
                  ? 'View paused. Application capture continues.'
                  : 'Waiting for and displaying request events.'}{' '}
              History is bounded and temporary; newest 200 requests are shown.
            </p>
            <NetworkCoverageDetails coverage={result.coverage} />
            {filters}
          </PanelSection>
          {!result.rows.length && (
            <PanelSection>
              <h2>No request events retained</h2>
              <p>
                Install @bkb/sdk/network, forward events with createNetworkReporter(logger), then
                report javascriptCoverage(capture). Expo Go is unsupported.
              </p>
            </PanelSection>
          )}
          {!!result.rows.length && (
            <InspectionPane
              scope={'network:' + target.id + ':' + target.runtimeInstanceId}
              label="Network"
              selectedId={selected?.id ?? ''}
              close={() => select('')}
              list={
                <NetworkTable rows={rows.slice(0, 50)} selectedId={selectedId} select={select} />
              }
              detail={selected ? <NetworkDetail row={selected} /> : null}
            />
          )}
          {rows.length > 50 && (
            <PanelSection>
              <p>Showing the first 50 matches. Refine the filter to inspect more requests.</p>
            </PanelSection>
          )}
        </>
      )}
    </>
  );
}
function NetworkFilters({
  query,
  setQuery,
  errorsOnly,
  setErrorsOnly,
  sort,
  setSort,
  select,
}: {
  query: string;
  setQuery: (value: string) => void;
  errorsOnly: string;
  setErrorsOnly: (value: string) => void;
  sort: string;
  setSort: (value: string) => void;
  select: (id: string) => void;
}): React.JSX.Element {
  return (
    <FieldGrid>
      <Field>
        Filter method / URL
        <TextField
          aria-label="Filter network requests"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            select('');
          }}
        />
      </Field>
      <Field>
        Request status
        <SelectField
          aria-label="Network status"
          value={errorsOnly}
          onChange={(event) => {
            setErrorsOnly(event.target.value);
            select('');
          }}
        >
          <option value="all">All requests</option>
          <option value="errors">HTTP errors and failures</option>
        </SelectField>
      </Field>
      <Field>
        Sort requests
        <SelectField
          aria-label="Sort network requests"
          value={sort}
          onChange={(event) => setSort(event.target.value)}
        >
          <option value="newest">Newest first</option>
          <option value="slowest">Slowest first</option>
        </SelectField>
      </Field>
    </FieldGrid>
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
    <Disclosure label="Network coverage">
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
    </Disclosure>
  );
}
