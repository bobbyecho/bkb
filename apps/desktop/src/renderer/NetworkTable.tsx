import { Fragment } from 'react';
import type { NetworkRow } from '@bkb/protocol';
import { methodTone, statusTone } from './network-tone';
import { formatBytes } from './network-body';
import { rowSizeBytes } from './network-filter';
import { DataTable, SelectableTableRow, TableAction } from './ui/DataTable';
import { InlineDetailRow } from './ui/InlineDetail';

const COLUMNS = ['Method', 'URL', 'Status', 'Size', 'Duration'];

function NetworkTableRow({
  row,
  selected,
  select,
}: {
  row: NetworkRow;
  selected: boolean;
  select: (id: string) => void;
}): React.JSX.Element {
  const event = row.start ?? row.latest;
  const size = rowSizeBytes(row);
  return (
    <SelectableTableRow selected={selected}>
      <td>
        <span className={'ui-tone ui-tone--' + methodTone(event.method)}>{event.method}</span>
      </td>
      <td className="ui-table-action-cell">
        <TableAction
          data-inspection-key={row.id}
          selected={selected}
          aria-label={event.method + ' ' + event.url}
          onClick={() => select(row.id)}
        >
          <span className="code ui-wrap">{event.url}</span>
        </TableAction>
      </td>
      <td>
        <span className={'ui-tone ui-tone--' + statusTone(row)}>{row.status}</span>
      </td>
      <td>{size === undefined ? 'Unavailable' : formatBytes(size)}</td>
      <td>
        {row.end?.durationMs === undefined ? 'Unavailable' : row.end.durationMs.toFixed(1) + ' ms'}
      </td>
    </SelectableTableRow>
  );
}

export function NetworkTable({
  rows,
  selectedId,
  select,
  detail,
}: {
  rows: NetworkRow[];
  selectedId: string;
  select: (id: string) => void;
  detail: (() => React.JSX.Element) | undefined;
}): React.JSX.Element {
  return (
    <DataTable caption="Network requests" headers={COLUMNS} layout="request">
      {rows.map((row) => (
        <Fragment key={row.id}>
          <NetworkTableRow row={row} selected={selectedId === row.id} select={select} />
          {detail && selectedId === row.id && (
            <InlineDetailRow colSpan={COLUMNS.length} close={() => select(row.id)}>
              {detail()}
            </InlineDetailRow>
          )}
        </Fragment>
      ))}
      {!rows.length && (
        <tr>
          <td colSpan={COLUMNS.length}>No requests match the filter.</td>
        </tr>
      )}
    </DataTable>
  );
}
