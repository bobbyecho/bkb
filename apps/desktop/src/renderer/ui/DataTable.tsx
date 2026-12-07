import type { ComponentPropsWithRef, ReactNode } from 'react';
import { SelectableRow } from './SelectableRow';

export function DataTable({
  caption,
  headers,
  children,
  layout = 'source',
  hiddenHeaders = [],
}: {
  caption: string;
  headers: string[];
  children: ReactNode;
  // `fit`: columns that fit a narrow detail pane without scrolling sideways (value diffs, headers).
  // `timeline`: short leading columns (time, source, kind) and one wide last column.
  // `request`: a wide name column that cuts long names, then short method, status, type, size and time.
  // `request-condensed`: the name and status of `request`, beside an open detail pane.
  // `grid`: columns as wide as their values, one line per cell, scrolling sideways with the column
  // names kept in view (the rows of a database table).
  // `columns`: a one-line name that takes the rest, a short type, then badges that may wrap (a
  // schema's columns).
  // `outline`: names that take the width and a short count at the end, never wider than the pane.
  // `statements`: a time, a name and a keyword, one wide text column, then two short numbers (a
  // statement log); every cell on one line.
  layout?:
    | 'source'
    | 'equal'
    | 'details'
    | 'timeline'
    | 'fit'
    | 'request'
    | 'request-condensed'
    | 'grid'
    | 'columns'
    | 'outline'
    | 'statements';
  // Column names kept for screen readers but not drawn (an actions column of icon buttons).
  hiddenHeaders?: string[];
}): React.JSX.Element {
  return (
    <div className="ui-table-scroll" role="region" aria-label={caption} tabIndex={0}>
      <table
        className={'ui-table' + (layout === 'source' ? '' : ' ui-table--' + layout)}
        style={tableWidth(layout, headers.length)}
      >
        <caption className="visually-hidden">{caption}</caption>
        <thead>
          <tr>
            {headers.map((header) => (
              <th key={header} scope="col">
                {hiddenHeaders.includes(header) ? (
                  <span className="visually-hidden">{header}</span>
                ) : (
                  header
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
const INTERACTIVE = 'button, a, input, select, textarea, summary, [role="menu"], [popover]';

// A table row that is selected by clicking anywhere on it. The click is passed on to the row's
// TableAction button, so that button stays the one owner of what selecting does and the
// keyboard path (Tab, Enter) is unchanged. Clicks on other controls in the row (row actions,
// menus) and the end of a text selection drag do not select the row. Only this row draws the
// selected marker and background.
export function SelectableTableRow({
  selected,
  className = '',
  onClick,
  ...props
}: ComponentPropsWithRef<'tr'> & { selected: boolean }): React.JSX.Element {
  return (
    <tr
      {...props}
      data-selected={selected}
      className={`ui-table-row--selectable ${className}`}
      onClick={(event) => {
        onClick?.(event);
        const target = event.target instanceof Element ? event.target : null;
        if (!target || target.closest(INTERACTIVE) || window.getSelection()?.toString()) return;
        event.currentTarget.querySelector<HTMLButtonElement>('.ui-table-action')?.click();
      }}
    />
  );
}

export function TableAction(
  props: ComponentPropsWithRef<'button'> & { selected: boolean },
): React.JSX.Element {
  return <SelectableRow {...props} className={`ui-table-action ${props.className ?? ''}`} />;
}

// `equal` grows with its column count, so its columns keep a readable width and the table
// scrolls sideways instead.
function tableWidth(layout: string, columns: number): React.CSSProperties | undefined {
  return layout === 'equal' ? { minWidth: columns * 160 } : undefined;
}

// A full-width label row that names the group of rows under it (for example Running and
// Not running). `columns` is the table's column count.
export function DataTableGroup({
  label,
  columns,
}: {
  label: string;
  columns: number;
}): React.JSX.Element {
  return (
    <tr className="ui-table-group">
      <th scope="rowgroup" colSpan={columns} title={label}>
        {label}
      </th>
    </tr>
  );
}
