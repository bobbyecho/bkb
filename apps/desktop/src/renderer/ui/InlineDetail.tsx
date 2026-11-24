import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';

// A table row's detail opened in place below it (a narrow pane), like the Console accordion:
// it scrolls into view and Escape closes it.
export function InlineDetailRow({
  colSpan,
  close,
  children,
}: {
  colSpan: number;
  close: () => void;
  children: ReactNode;
}): React.JSX.Element {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.scrollIntoView({ block: 'nearest' });
  }, []);
  return (
    <tr className="ui-inline-detail">
      <td colSpan={colSpan}>
        <div
          ref={box}
          className="event-inline"
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.stopPropagation();
              close();
            }
          }}
        >
          {children}
        </div>
      </td>
    </tr>
  );
}
