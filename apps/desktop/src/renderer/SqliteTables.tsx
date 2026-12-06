import { useState } from 'react';
import type { SqliteFilesState, SqliteTable, Target } from '@bkb/protocol';
import { DataTable, DataTableGroup, SelectableTableRow, TableAction } from './ui/DataTable';
import { EmptyState } from './ui/EmptyState';
import { PanelHeader } from './ui/Layout';
import { SegmentedControl } from './ui/SegmentedControl';
import { refreshKey, sqliteDatabases } from './sqlite-model';
import type { SqliteDatabase, SqliteModel } from './sqlite-model';
import { useSqliteSchemas } from './use-sqlite-schemas';
import type { SchemaState } from './use-sqlite-schemas';
import { SqliteRows, SqliteSchema } from './SqliteTableContent';

interface Selection {
  databaseId: string;
  table: string;
}

// Databases with their tables and row counts beside the rows (or the schema) of the chosen
// table. Each database says where it is read from; one that cannot be read gives the reason.
export function SqliteTables({
  target,
  model,
  files,
  query,
}: {
  target: Target;
  model: SqliteModel;
  files: SqliteFilesState | undefined;
  query: string;
}): React.JSX.Element {
  const [chosen, choose] = useState<Selection | undefined>();
  const [mode, setMode] = useState<'rows' | 'schema'>('rows');
  const databases = sqliteDatabases(model, files);
  const keys = new Map(databases.map((database) => [database.id, refreshKey(model, database)]));
  const schemas = useSqliteSchemas(target, databases, keys);
  if (!databases.length) return <NoDatabase model={model} files={files} />;
  const selection = chosen ?? firstTable(databases, schemas);
  const database = databases.find((candidate) => candidate.id === selection?.databaseId);
  const schema = database ? schemas.get(database.id) : undefined;
  const table =
    schema?.status === 'ready'
      ? schema.tables.find((candidate) => candidate.name === selection?.table)
      : undefined;
  return (
    <div className="sqlite-tables">
      <DatabaseList
        databases={databases}
        schemas={schemas}
        query={query}
        selection={selection}
        choose={choose}
      />
      <div className="sqlite-tables__content">
        {database && table ? (
          <>
            <TableHeader database={database} table={table} mode={mode} setMode={setMode} />
            {mode === 'rows' ? (
              <SqliteRows
                target={target}
                database={database}
                table={table}
                refresh={keys.get(database.id) ?? ''}
              />
            ) : (
              <SqliteSchema table={table} />
            )}
          </>
        ) : (
          <EmptyState icon="storage" title="Choose a table">
            Pick a table on the left to see its rows and schema.
          </EmptyState>
        )}
      </div>
    </div>
  );
}

function firstTable(
  databases: SqliteDatabase[],
  schemas: Map<string, SchemaState>,
): Selection | undefined {
  for (const database of databases) {
    const schema = schemas.get(database.id);
    const table = schema?.status === 'ready' ? schema.tables[0] : undefined;
    if (table) return { databaseId: database.id, table: table.name };
  }
  return undefined;
}

function NoDatabase({
  model,
  files,
}: {
  model: SqliteModel;
  files: SqliteFilesState | undefined;
}): React.JSX.Element {
  if (!files || files.status === 'listing')
    return (
      <EmptyState icon="storage" title="Looking for databases">
        BKB is checking the app&rsquo;s open connections and the files in its sandbox.
      </EmptyState>
    );
  if (files.status === 'unavailable' && !model.connections.length)
    return (
      <EmptyState icon="storage" title="Cannot read the database files">
        {files.reason ?? 'BKB could not list the app sandbox.'}
      </EmptyState>
    );
  return (
    <EmptyState icon="storage" title="No database found">
      The app has no open SQLite connection, and BKB found no SQLite file in its sandbox.
    </EmptyState>
  );
}

function sourceLabel(database: SqliteDatabase): string {
  return database.name + (database.source === 'app' ? ' (app)' : ' (file)');
}

function DatabaseList({
  databases,
  schemas,
  query,
  selection,
  choose,
}: {
  databases: SqliteDatabase[];
  schemas: Map<string, SchemaState>;
  query: string;
  selection: Selection | undefined;
  choose: (selection: Selection) => void;
}): React.JSX.Element {
  const needle = query.trim().toLowerCase();
  return (
    <div className="sqlite-tables__list">
      <DataTable caption="Databases and tables" headers={['Table', 'Rows']}>
        {databases.map((database) => (
          <DatabaseGroup
            key={database.id}
            database={database}
            schema={schemas.get(database.id)}
            matches={(table) =>
              !needle || (database.name + '\n' + table.name).toLowerCase().includes(needle)
            }
            selection={selection}
            choose={choose}
          />
        ))}
      </DataTable>
    </div>
  );
}

function DatabaseGroup({
  database,
  schema,
  matches,
  selection,
  choose,
}: {
  database: SqliteDatabase;
  schema: SchemaState | undefined;
  matches: (table: SqliteTable) => boolean;
  selection: Selection | undefined;
  choose: (selection: Selection) => void;
}): React.JSX.Element {
  const note = groupNote(database, schema);
  const tables = schema?.status === 'ready' ? schema.tables.filter(matches) : [];
  return (
    <>
      <DataTableGroup label={sourceLabel(database)} columns={2} />
      {note && (
        <tr>
          <td colSpan={2} className="sqlite-tables__note">
            {note}
          </td>
        </tr>
      )}
      {tables.map((table) => {
        const selected = selection?.databaseId === database.id && selection.table === table.name;
        return (
          <SelectableTableRow key={table.name} selected={selected}>
            <td className="ui-table-action-cell">
              <TableAction
                selected={selected}
                onClick={() => choose({ databaseId: database.id, table: table.name })}
              >
                <span className="code ui-truncate">{table.name}</span>
              </TableAction>
            </td>
            <td className="code">{table.rowCount ?? '-'}</td>
          </SelectableTableRow>
        );
      })}
    </>
  );
}

// The line under a database that has no tables to list, saying why.
function groupNote(database: SqliteDatabase, schema: SchemaState | undefined): string | undefined {
  if (database.source === 'file' && !database.file.readable)
    return database.file.reason ?? 'This file cannot be read.';
  if (!schema || schema.status === 'loading') return 'Reading tables…';
  if (schema.status === 'failed') return schema.reason;
  if (!schema.tables.length) return 'No tables.';
  if (schema.truncated)
    return 'The first ' + schema.tables.length + ' tables, in name order; the rest did not fit.';
  return undefined;
}

function TableHeader({
  database,
  table,
  mode,
  setMode,
}: {
  database: SqliteDatabase;
  table: SqliteTable;
  mode: 'rows' | 'schema';
  setMode: (mode: 'rows' | 'schema') => void;
}): React.JSX.Element {
  const count = table.rowCount === null ? '' : table.rowCount.toLocaleString('en-US') + ' rows in ';
  const source =
    database.source === 'app' ? ', read through the app' : ', read from a copy of the file';
  return (
    <PanelHeader>
      <div>
        <h2 className="code ui-truncate">{table.name}</h2>
        <p>{count + database.name + source}</p>
      </div>
      <SegmentedControl
        label="Table view"
        value={mode}
        onChange={setMode}
        options={[
          { value: 'rows', label: 'Rows' },
          { value: 'schema', label: 'Schema' },
        ]}
      />
    </PanelHeader>
  );
}
