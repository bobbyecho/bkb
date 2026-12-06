import { useState } from 'react';
import type { SqliteCell, SqliteTable, Target } from '@bkb/protocol';
import { Button } from './ui/Button';
import { DataTable, SelectableTableRow, TableAction } from './ui/DataTable';
import { DetailFacts } from './ui/DetailFacts';
import { DetailPanel, DetailUnavailable } from './ui/DetailPanel';
import { EmptyState } from './ui/EmptyState';
import { InspectionPane } from './ui/InspectionPane';
import type { DetailControls } from './ui/InspectionPane';
import { KeyValueList } from './ui/KeyValueList';
import { PanelSection } from './ui/Layout';
import { StatusNote } from './ui/StatusNote';
import type { SqliteDatabase } from './sqlite-model';
import { cellText, rowEntries } from './sqlite-rows';
import { useSqliteRows } from './use-sqlite-rows';

// The rows of one table, a page at a time; a row opens its columns as name and value. The rows
// are read again when the app writes through this connection or the file's copy changes, and
// the selection and scroll position stay where they were.
export function SqliteRows({
  target,
  database,
  table,
  refresh,
}: {
  target: Target;
  database: SqliteDatabase;
  table: SqliteTable;
  refresh: string;
}): React.JSX.Element {
  const { state, loadMore } = useSqliteRows(target, database, table.name, refresh);
  const [selected, select] = useState(-1);
  if (state.status === 'loading')
    return <StatusNote role="status">Reading rows of {table.name}…</StatusNote>;
  if (state.status === 'failed')
    return (
      <EmptyState icon="storage" title="Cannot read this table">
        {state.reason}
      </EmptyState>
    );
  if (!state.rows.length)
    return (
      <EmptyState icon="storage" title="No rows">
        {table.name} is empty.
      </EmptyState>
    );
  const row = state.rows[selected];
  return (
    <InspectionPane
      scope={'sqlite-rows:' + target.id + ':' + database.id + ':' + table.name}
      label={table.name + ' rows'}
      selectedId={row ? String(selected) : ''}
      close={() => select(-1)}
      list={
        <>
          <RowsTable
            table={table.name}
            columns={state.columns}
            rows={state.rows}
            selected={selected}
            select={select}
          />
          {state.nextOffset !== null && (
            <div className="sqlite-rows__more">
              <Button onClick={loadMore}>Load more rows</Button>
            </div>
          )}
        </>
      }
      detail={(controls) =>
        row ? (
          <RowDetail
            table={table.name}
            index={selected}
            columns={state.columns}
            row={row}
            controls={controls}
          />
        ) : (
          <DetailUnavailable
            label="Row"
            message="This row is no longer in the table."
            controls={controls}
          />
        )
      }
    />
  );
}

function RowsTable({
  table,
  columns,
  rows,
  selected,
  select,
}: {
  table: string;
  columns: string[];
  rows: SqliteCell[][];
  selected: number;
  select: (index: number) => void;
}): React.JSX.Element {
  return (
    <DataTable caption={'Rows of ' + table} headers={['#', ...columns]}>
      {rows.map((row, index) => (
        <SelectableTableRow key={index} selected={selected === index}>
          <td className="ui-table-action-cell">
            <TableAction
              data-inspection-key={String(index)}
              selected={selected === index}
              onClick={() => select(index)}
            >
              <span className="code">{index + 1}</span>
            </TableAction>
          </td>
          {columns.map((column, cell) => (
            <td key={column} className="code ui-truncate" title={cellText(row[cell] ?? null)}>
              {cellText(row[cell] ?? null)}
            </td>
          ))}
        </SelectableTableRow>
      ))}
    </DataTable>
  );
}

function RowDetail({
  table,
  index,
  columns,
  row,
  controls,
}: {
  table: string;
  index: number;
  columns: string[];
  row: SqliteCell[];
  controls: DetailControls;
}): React.JSX.Element {
  return (
    <DetailPanel
      label="Row"
      lead={<span className="code">{table + ' row ' + (index + 1)}</span>}
      controls={controls}
      tone="plain"
    >
      <PanelSection>
        <KeyValueList label="Columns" entries={rowEntries(columns, row)} />
      </PanelSection>
    </DetailPanel>
  );
}

// The columns with their types and keys, and the indexes, of one table.
export function SqliteSchema({ table }: { table: SqliteTable }): React.JSX.Element {
  return (
    <div className="sqlite-schema">
      <DetailFacts
        label="Table facts"
        facts={[
          { label: 'Kind', value: table.type === 'view' ? 'View' : 'Table' },
          { label: 'Row id', value: table.withoutRowid ? 'WITHOUT ROWID' : 'rowid', mono: true },
          {
            label: 'Rows',
            value: table.rowCount === null ? '-' : String(table.rowCount),
            mono: true,
          },
        ]}
      />
      <DataTable
        caption={'Columns of ' + table.name}
        headers={['Column', 'Type', 'Not null', 'Primary key', 'Default']}
      >
        {table.columns.map((column) => (
          <tr key={column.name}>
            <td className="code">{column.name}</td>
            <td className="code">{column.type || '-'}</td>
            <td>{column.notNull ? 'Yes' : 'No'}</td>
            <td>{column.primaryKey ? 'Yes, position ' + column.primaryKey : 'No'}</td>
            <td className="code">{column.defaultValue ?? '-'}</td>
          </tr>
        ))}
      </DataTable>
      <DataTable caption={'Indexes of ' + table.name} headers={['Index']}>
        {table.indexes.length ? (
          table.indexes.map((name) => (
            <tr key={name}>
              <td className="code">{name}</td>
            </tr>
          ))
        ) : (
          <tr>
            <td>No indexes.</td>
          </tr>
        )}
      </DataTable>
    </div>
  );
}
