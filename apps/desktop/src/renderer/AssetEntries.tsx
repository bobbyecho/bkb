import { createViewState } from './use-view-state';
import { useEffect, useState } from 'react';
import type { AssetPage, AssetQuery, AssetRow } from '@bkb/protocol/assets-workbench';
import { Button } from './ui/Button';
import { ActionGroup, PanelSection } from './ui/Layout';
import { DataTable, SelectableTableRow, TableAction } from './ui/DataTable';
import { operationError } from './use-agent';
import { bytesLabel } from './AssetSummary';

const useAssetPage = createViewState(() => ({ offsets: [0] }));

export function AssetEntries({
  query,
  select,
  selectedId,
  onRows,
}: {
  selectedId: string;
  onRows: (rows: AssetRow[]) => void;
  query: AssetQuery;
  select: (row: AssetRow) => void;
}): React.JSX.Element {
  const [page, setPage] = useState<AssetPage>();
  const [error, setError] = useState('');
  const [paging, setPaging] = useAssetPage(JSON.stringify(query));
  const offsets = paging.offsets;
  const setOffsets = (update: (previous: number[]) => number[]): void =>
    setPaging((previous) => ({ offsets: update(previous.offsets) }));
  const offset = offsets.at(-1) ?? 0;
  useEffect(() => {
    let current = true;
    setPage(undefined);
    setError('');
    window.bkb.assets
      .page({ ...query, offset })
      .then((next) => {
        if (current) {
          setPage(next);
          onRows(next.rows);
        }
      })
      .catch((error: unknown) => {
        if (current) setError(operationError(error));
      });
    return () => {
      current = false;
    };
  }, [query, offset, onRows]);
  return (
    <PanelSection>
      <h2>Size ranking</h2>
      {error && <p role="alert">{error}</p>}
      {!page && !error && <p role="status">Loading entries…</p>}
      {page && (
        <>
          <p>
            {page.total} matching {page.total === 1 ? 'entry' : 'entries'}.{' '}
            {query.baselineId
              ? 'Ranked by absolute byte delta.'
              : 'Ranked by bytes, largest first.'}
          </p>
          {!page.rows.length ? (
            <p>No matching entries.</p>
          ) : (
            <AssetRankingTable
              rows={page.rows}
              selected={selectedId}
              select={(row) => {
                select(row);
              }}
            />
          )}
          <ActionGroup>
            <Button
              disabled={offset === 0}
              onClick={() => setOffsets((previous) => previous.slice(0, -1))}
            >
              Previous entries
            </Button>
            <Button
              disabled={page.nextOffset === undefined}
              onClick={() => setOffsets((previous) => [...previous, page.nextOffset ?? offset])}
            >
              Next entries
            </Button>
          </ActionGroup>
        </>
      )}
    </PanelSection>
  );
}

function AssetRankingTable({
  rows,
  selected,
  select,
}: {
  rows: AssetRow[];
  selected: string;
  select: (row: AssetRow) => void;
}): React.JSX.Element {
  return (
    <DataTable caption="Bundle size ranking" headers={['Entry', 'Bytes', 'Delta', 'Status']}>
      {rows.map((row) => (
        <SelectableTableRow key={row.id} selected={row.id === selected}>
          <td className="ui-table-action-cell">
            <TableAction
              data-inspection-key={row.id}
              selected={row.id === selected}
              onClick={() => {
                select(row);
              }}
            >
              <span>{row.name}</span>
              <span className="muted">
                {row.category}
                {row.packageName ? ` / ${row.packageName}` : ''}
              </span>
            </TableAction>
          </td>
          <td className="code">{bytesLabel(row.bytes)}</td>
          <td className="code">
            {row.deltaBytes === undefined
              ? 'Not compared'
              : `${row.deltaBytes > 0 ? '+' : ''}${bytesLabel(row.deltaBytes)}`}
          </td>
          <td>{row.change ?? (row.duplicateGroup ? 'Duplicate content' : 'Included')}</td>
        </SelectableTableRow>
      ))}
    </DataTable>
  );
}
