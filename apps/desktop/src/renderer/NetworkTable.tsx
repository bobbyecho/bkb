import { Fragment } from 'react';
import type { NetworkRow } from '@bkb/protocol';
import { networkCells } from './network-cell';
import { methodTone } from './network-tone';
import { DataTable, SelectableTableRow, TableAction } from './ui/DataTable';
import { InlineDetailRow } from './ui/InlineDetail';

// The columns of Chrome's Network panel without Initiator, which BKB does not capture. Method is
// the one column Chrome hides by default and BKB keeps: a failed POST is what it is used for.
const COLUMNS = ['Name', 'Method', 'Status', 'Type', 'Size', 'Time'];

function NetworkTableRow({
  row,
  selected,
  select,
}: {
  row: NetworkRow;
  selected: boolean;
  select: (id: string) => void;
}): React.JSX.Element {
  const cells = networkCells(row);
  return (
    <SelectableTableRow selected={selected} data-failed={cells.failed}>
      <td className="ui-table-action-cell">
        <TableAction
          data-inspection-key={row.id}
          selected={selected}
          aria-label={cells.method + ' ' + cells.url}
          title={cells.url}
          onClick={() => select(row.id)}
        >
          <span className="code ui-truncate">{cells.name}</span>
        </TableAction>
      </td>
      <td>
        <span className={'ui-tone ui-tone--' + methodTone(cells.method)}>{cells.method}</span>
      </td>
      <td>
        <span className={'ui-tone ui-tone--' + cells.status.tone} title={cells.status.title}>
          {cells.status.text}
        </span>
      </td>
      <td>{cells.type}</td>
      <td title={cells.size.title}>{cells.size.text}</td>
      <td title={cells.time.title}>{cells.time.text}</td>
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
