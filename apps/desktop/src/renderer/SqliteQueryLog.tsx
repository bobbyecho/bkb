import { useState } from 'react';
import { SQLITE_STATEMENT_CHARACTERS } from '@bkb/protocol';
import type { Target } from '@bkb/protocol';
import { Button } from './ui/Button';
import { ContentBox } from './ui/ContentBox';
import { DataTable, SelectableTableRow, TableAction } from './ui/DataTable';
import { DetailPanel, DetailUnavailable } from './ui/DetailPanel';
import type { DetailFact } from './ui/DetailFacts';
import { EmptyState } from './ui/EmptyState';
import { FollowTail } from './ui/FollowTail';
import { InspectionPane } from './ui/InspectionPane';
import type { DetailControls } from './ui/InspectionPane';
import { PanelSection } from './ui/Layout';
import { StatusBadge } from './ui/StatusBadge';
import { formatUpdateTime } from './store-update-rows';
import { useCopyText } from './use-copy-text';
import type { StatementEntry } from './sqlite-model';
import {
  connectionName,
  durationText,
  matchesStatement,
  oneLine,
  operationOf,
  paramsText,
  rowsText,
} from './sqlite-rows';

// Every statement the app ran, oldest first, following the newest while the reader stays at the
// end. A failed statement is drawn in the error colour and says so in words in its detail.
export function SqliteQueryLog({
  target,
  statements,
  unavailable,
  query,
  resetSearch,
}: {
  target: Target;
  statements: StatementEntry[];
  // Why there can be no statements: the library has no adapter.
  unavailable: string | undefined;
  query: string;
  resetSearch: () => void;
}): React.JSX.Element {
  const [selectedId, select] = useState('');
  const rows = statements.filter((entry) => matchesStatement(entry, query));
  const selected = rows.find((entry) => entry.id === selectedId);
  if (!statements.length) return <QueryLogEmpty unavailable={unavailable} />;
  if (!rows.length)
    return (
      <EmptyState
        icon="search"
        title="No matching statements"
        actions={<Button onClick={resetSearch}>Clear search</Button>}
      >
        No statement matches the search.
      </EmptyState>
    );
  return (
    <InspectionPane
      scope={'sqlite-log:' + target.id + ':' + target.runtimeInstanceId}
      label="Query log"
      selectedId={selected?.id ?? ''}
      close={() => select('')}
      list={
        <>
          <StatementTable rows={rows} selectedId={selectedId} select={select} />
          <FollowTail count={rows.length} />
        </>
      }
      detail={(controls) =>
        selected ? (
          <StatementDetail entry={selected} controls={controls} />
        ) : (
          <DetailUnavailable
            label="Statement"
            message="This statement is no longer retained."
            controls={controls}
          />
        )
      }
    />
  );
}

function QueryLogEmpty({ unavailable }: { unavailable: string | undefined }): React.JSX.Element {
  if (unavailable)
    return (
      <EmptyState icon="storage" title="Query log not available">
        {unavailable} Tables still shows the databases BKB can read from their files.
      </EmptyState>
    );
  return (
    <EmptyState icon="storage" title="No statements yet">
      Statements the app runs show up here as they happen.
    </EmptyState>
  );
}

function StatementTable({
  rows,
  selectedId,
  select,
}: {
  rows: StatementEntry[];
  selectedId: string;
  select: (id: string) => void;
}): React.JSX.Element {
  return (
    <DataTable
      caption="Query log"
      headers={['Time', 'Connection', 'Operation', 'Statement', 'Duration', 'Rows']}
      layout="timeline"
    >
      {rows.map((entry) => {
        const { statement } = entry;
        const tone = statement.error ? 'ui-tone ui-tone--danger' : undefined;
        return (
          <SelectableTableRow key={entry.id} selected={selectedId === entry.id}>
            <td className="ui-table-action-cell">
              <TableAction
                data-inspection-key={entry.id}
                selected={selectedId === entry.id}
                onClick={() => select(entry.id)}
              >
                <span className="code">{formatUpdateTime(statement.startedAt)}</span>
              </TableAction>
            </td>
            <td className="code ui-truncate" title={connectionName(entry)}>
              {connectionName(entry)}
            </td>
            <td className="code">
              <span className={tone}>{operationOf(statement)}</span>
            </td>
            <td className="code ui-truncate" title={oneLine(statement.sql)}>
              <span className={tone}>{oneLine(statement.sql)}</span>
            </td>
            <td className="code">{durationText(statement.durationMs)}</td>
            <td className="code">{rowsText(statement)}</td>
          </SelectableTableRow>
        );
      })}
    </DataTable>
  );
}

function statementFacts(entry: StatementEntry): DetailFact[] {
  const { statement } = entry;
  const count = (value: number | null): string => (value === null ? '-' : String(value));
  return [
    { label: 'Time', value: formatUpdateTime(statement.startedAt), mono: true },
    { label: 'Connection', value: connectionName(entry), mono: true },
    { label: 'Library', value: entry.connection?.library ?? 'Unknown' },
    { label: 'Method', value: statement.method, mono: true },
    { label: 'Duration', value: durationText(statement.durationMs), mono: true },
    { label: 'Rows returned', value: count(statement.rows), mono: true },
    { label: 'Rows changed', value: count(statement.changes), mono: true },
    { label: 'Last insert row id', value: count(statement.lastInsertRowId), mono: true },
    {
      label: 'Transaction',
      value: statement.transactionId ?? 'None',
      mono: !!statement.transactionId,
    },
  ];
}

function StatementDetail({
  entry,
  controls,
}: {
  entry: StatementEntry;
  controls: DetailControls;
}): React.JSX.Element {
  const { statement } = entry;
  const copy = useCopyText();
  return (
    <DetailPanel
      label="Statement"
      lead={<span className="code">{operationOf(statement)}</span>}
      badge={statement.error ? <StatusBadge tone="danger">Failed</StatusBadge> : undefined}
      facts={statementFacts(entry)}
      controls={controls}
      tone="plain"
    >
      {statement.error && (
        <PanelSection>
          <h3 className="ui-tone ui-tone--danger">Error</h3>
          <ContentBox label="Error message" text={statement.error} />
        </PanelSection>
      )}
      <PanelSection>
        <h3>Statement</h3>
        <ContentBox
          label="Statement text"
          text={statement.sql}
          copy={{ label: 'Copy statement', onCopy: () => copy(statement.sql, 'the statement') }}
        >
          {statement.sqlTruncated && (
            <p className="ui-content-box__notice">
              The app sent the first {SQLITE_STATEMENT_CHARACTERS.toLocaleString('en-US')}{' '}
              characters of this statement.
            </p>
          )}
        </ContentBox>
      </PanelSection>
      <PanelSection>
        <h3>Parameters</h3>
        <ContentBox label="Parameters" text={paramsText(statement.params)} />
      </PanelSection>
    </DetailPanel>
  );
}
