import type { ComponentPropsWithRef, ReactNode } from 'react';
import { SelectableRow } from './SelectableRow';

export function DataTable({
  caption,
  headers,
  children,
  layout = 'source',
}: {
  caption: string;
  headers: string[];
  children: ReactNode;
  // `timeline`: short leading columns (time, source, kind) and one wide last column.
  layout?: 'source' | 'equal' | 'details' | 'timeline';
}): React.JSX.Element {
  return (
    <div className="ui-table-scroll" role="region" aria-label={caption} tabIndex={0}>
      <table
        className={'ui-table' + (layout === 'source' ? '' : ' ui-table--' + layout)}
        style={layout === 'equal' ? { minWidth: headers.length * 160 } : undefined}
      >
        <caption className="visually-hidden">{caption}</caption>
        <thead>
          <tr>
            {headers.map((header) => (
              <th key={header} scope="col">
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
export function TableAction(
  props: ComponentPropsWithRef<'button'> & { selected: boolean },
): React.JSX.Element {
  return <SelectableRow {...props} className={`ui-table-action ${props.className ?? ''}`} />;
}
