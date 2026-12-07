import { Fragment, useState } from 'react';
import type { SqliteCell, SqliteColumn, SqliteTable, Target } from '@bkb/protocol';
import { Button } from './ui/Button';
import { DataTable, SelectableTableRow, TableAction } from './ui/DataTable';
import { DetailFacts } from './ui/DetailFacts';
import { DetailPanel, DetailUnavailable } from './ui/DetailPanel';
import { EmptyState } from './ui/EmptyState';
import { InlineDetailRow } from './ui/InlineDetail';
import { InspectionPane } from './ui/InspectionPane';
import type { DetailControls } from './ui/InspectionPane';
import { StatusBadge } from './ui/StatusBadge';
import { StatusNote } from './ui/StatusNote';
import type { SqliteDatabase } from './sqlite-model';
import { cellDetail, cellText, isLongCell, matchesRow } from './sqlite-rows';
import { SQLITE_ROW_CAP, useSqliteRows } from './use-sqlite-rows';
import type { RowsState } from './use-sqlite-rows';

interface ShownRow {
  index: number;
  cells: SqliteCell[];
}

// The rows of one table, every page read by itself up to SQLITE_ROW_CAP; the row search filters
// what was read. A row's detail opens beside the rows on a wide pane and under its row on a narrow
// one, as in Network. The rows are read again when the app writes or the file's copy changes, and
// the selection and scroll position stay.
export function SqliteRows({
  target,
  database,
  table,
  refresh,
  search,
  resetSearch,
}: {
  target: Target;
  database: SqliteDatabase;
  table: SqliteTable;
  refresh: string;
  search: string;
  resetSearch: () => void;
}): React.JSX.Element {
  const state = useSqliteRows(target, database, table.name, refresh);
  const [selected, select] = useState(-1);
  const shown =
    state.status === 'ready'
      ? state.rows
          .map((cells, index) => ({ index, cells }))
          .filter((row) => matchesRow(state.columns, row.cells, search))
      : [];
  if (state.status !== 'ready' || !shown.length)
    return <RowsEmpty state={state} table={table.name} resetSearch={resetSearch} />;
  const row = state.rows[selected];
  const close = (): void => select(-1);
  const detail = (controls: DetailControls): React.JSX.Element =>
    row ? (
      <RowDetail index={selected} columns={state.columns} row={row} controls={controls} />
    ) : (
      <DetailUnavailable
        label="Row"
        message="This row is no longer in the table."
        controls={controls}
      />
    );
  return (
    <InspectionPane
      scope={'sqlite-rows:' + target.id + ':' + database.id + ':' + table.name}
      label={table.name + ' rows'}
      selectedId={row ? String(selected) : ''}
      close={close}
      inline
      list={({ wide }) => (
        <>
          <RowsTable
            table={table.name}
            columns={state.columns}
            rows={shown}
            selected={selected}
            // Choosing the open row of the accordion closes it again.
            select={(index) => select(!wide && index === selected ? -1 : index)}
            detail={wide ? undefined : () => detail({ close, wide: true, label: 'Rows' })}
          />
          <RowsNote read={state.rows.length} reading={state.reading} more={state.more} />
        </>
      )}
      detail={detail}
    />
  );
}

// Why there is no row to show: still reading, a failed read, an empty table or a search that
// matches nothing.
function RowsEmpty({
  state,
  table,
  resetSearch,
}: {
  state: RowsState;
  table: string;
  resetSearch: () => void;
}): React.JSX.Element {
  if (state.status === 'loading')
    return <StatusNote role="status">Reading rows of {table}…</StatusNote>;
  if (state.status === 'failed')
    return (
      <EmptyState icon="storage" title="Cannot read this table">
        {state.reason}
      </EmptyState>
    );
  if (!state.rows.length)
    return (
      <EmptyState icon="storage" title="No rows">
        {table} is empty.
      </EmptyState>
    );
  return (
    <EmptyState
      icon="search"
      title="No matching rows"
      actions={<Button onClick={resetSearch}>Clear search</Button>}
    >
      No row read so far matches the search.
    </EmptyState>
  );
}

function RowsNote({
  read,
  reading,
  more,
}: {
  read: number;
  reading: boolean;
  more: boolean;
}): React.JSX.Element | null {
  if (reading)
    return (
      <StatusNote role="status">
        Reading more rows… {read.toLocaleString('en-US')} so far.
      </StatusNote>
    );
  if (more)
    return (
      <StatusNote role="status">
        The first {SQLITE_ROW_CAP.toLocaleString('en-US')} rows; the table has more.
      </StatusNote>
    );
  return null;
}

function Cell({ cell }: { cell: SqliteCell }): React.JSX.Element {
  const text = cellText(cell);
  if (cell === null) return <span className="sqlite-cell--null">NULL</span>;
  if (!isLongCell(cell)) return <>{text}</>;
  return (
    <span className="sqlite-cell--long" title={text}>
      {text}
    </span>
  );
}

// Every column reads from the left, the first one included; its cell holds the row's button.
function cellClass(position: number): string {
  return position === 0 ? 'code ui-table-action-cell' : 'code';
}

function RowsTable({
  table,
  columns,
  rows,
  selected,
  select,
  detail,
}: {
  table: string;
  columns: string[];
  rows: ShownRow[];
  selected: number;
  select: (index: number) => void;
  detail: (() => React.JSX.Element) | undefined;
}): React.JSX.Element {
  return (
    <DataTable caption={'Rows of ' + table} headers={columns} layout="grid">
      {rows.map(({ index, cells }) => (
        <Fragment key={index}>
          <SelectableTableRow selected={selected === index}>
            {columns.map((column, position) => {
              const cell = cells[position] ?? null;
              return (
                <td key={column} className={cellClass(position)}>
                  {position === 0 ? (
                    <TableAction
                      data-inspection-key={String(index)}
                      selected={selected === index}
                      aria-label={'Row ' + (index + 1)}
                      onClick={() => select(index)}
                    >
                      <Cell cell={cell} />
                    </TableAction>
                  ) : (
                    <Cell cell={cell} />
                  )}
                </td>
              );
            })}
          </SelectableTableRow>
          {detail && selected === index && (
            <InlineDetailRow colSpan={columns.length} close={() => select(index)}>
              {detail()}
            </InlineDetailRow>
          )}
        </Fragment>
      ))}
    </DataTable>
  );
}

function RowDetail({
  index,
  columns,
  row,
  controls,
}: {
  index: number;
  columns: string[];
  row: SqliteCell[];
  controls: DetailControls;
}): React.JSX.Element {
  return (
    <DetailPanel
      label="Row"
      lead={<span className="code">{'Row ' + (index + 1)}</span>}
      controls={controls}
      tone="plain"
    >
      <DetailFacts
        label="Columns"
        flush
        longLabels
        facts={columns.map((column, position) => ({
          label: column,
          value: cellDetail(row[position] ?? null),
          mono: true,
        }))}
      />
    </DetailPanel>
  );
}

// One table's columns in their declared order, each with its type and only the constraints it
// has, then its indexes. The row count is already in the list beside it.
export function SqliteSchema({ table }: { table: SqliteTable }): React.JSX.Element {
  const keyColumns = table.columns.filter((column) => column.primaryKey > 0).length;
  return (
    <div className="sqlite-schema">
      {(table.type === 'view' || table.withoutRowid) && (
        <StatusNote>
          {table.type === 'view'
            ? 'A view: its rows come from a query and cannot be changed directly.'
            : 'Stored without rowid, ordered by its primary key.'}
        </StatusNote>
      )}
      <DataTable
        caption={'Columns of ' + table.name}
        headers={['Column', 'Type', 'Constraints']}
        layout="columns"
      >
        {table.columns.map((column) => (
          <tr key={column.name}>
            <td className="code" title={column.name}>
              {column.name}
            </td>
            <td className="code">
              {column.type || <span className="sqlite-cell--null">Any</span>}
            </td>
            <td>
              <ColumnConstraints column={column} keyColumns={keyColumns} />
            </td>
          </tr>
        ))}
      </DataTable>
      <DataTable caption={'Indexes of ' + table.name} headers={['Index']}>
        {table.indexes.length ? (
          table.indexes.map((name) => (
            <tr key={name}>
              <td>
                <span className="sqlite-schema__index">
                  <span className="code" title={name}>
                    {name}
                  </span>
                  {AUTOMATIC_INDEX.test(name) && (
                    <StatusBadge title="SQLite made this index for a UNIQUE or PRIMARY KEY constraint.">
                      Automatic
                    </StatusBadge>
                  )}
                </span>
              </td>
            </tr>
          ))
        ) : (
          <tr>
            <td className="sqlite-cell--null">No indexes.</td>
          </tr>
        )}
      </DataTable>
    </div>
  );
}

// SQLite names the indexes it makes for a UNIQUE or PRIMARY KEY constraint this way.
const AUTOMATIC_INDEX = /^sqlite_autoindex_/;

// Badges for what a column has; a column with none (nullable, no default, not a key) shows none.
function ColumnConstraints({
  column,
  keyColumns,
}: {
  column: SqliteColumn;
  keyColumns: number;
}): React.JSX.Element {
  return (
    <span className="sqlite-schema__constraints">
      {column.primaryKey > 0 && (
        <StatusBadge tone="success">
          {keyColumns > 1 ? 'Primary key ' + column.primaryKey : 'Primary key'}
        </StatusBadge>
      )}
      {column.notNull && <StatusBadge>Not null</StatusBadge>}
      {column.defaultValue !== null && (
        <StatusBadge title={column.defaultValue}>
          Default <span className="code sqlite-schema__value">{column.defaultValue}</span>
        </StatusBadge>
      )}
    </span>
  );
}
