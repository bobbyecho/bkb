import { eventIdentity as logEventKey } from '@bkb/protocol';
export { logEventKey };
import { useCallback, useRef } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import type { LogEvent } from '@bkb/protocol';
import { SelectableRow } from './ui/SelectableRow';

interface Props {
  events: LogEvent[];
  selectedId: string;
  select: (event: LogEvent) => void;
}

export function EventList({ events, selectedId, select }: Props): React.JSX.Element {
  const viewport = useRef<HTMLDivElement>(null);
  const itemKey = useCallback(
    (index: number) => (events[index] ? logEventKey(events[index]) : index),
    [events],
  );
  const rows = useVirtualizer({
    count: events.length,
    getScrollElement: () => viewport.current,
    estimateSize: () => 72,
    getItemKey: itemKey,
    overscan: 5,
  });
  return (
    <div
      ref={viewport}
      className="event-stream"
      data-inspection-scroll
      aria-label="Captured events"
    >
      <div className="event-spacer" style={{ height: rows.getTotalSize() }}>
        {rows.getVirtualItems().map((row) => {
          const event = events[row.index];
          if (!event) return null;
          return (
            <SelectableRow
              key={row.key}
              ref={rows.measureElement}
              data-index={row.index}
              className="event-row"
              data-inspection-key={logEventKey(event)}
              selected={selectedId === logEventKey(event)}
              style={{ transform: `translateY(${row.start}px)` }}
              onClick={() => select(event)}
            >
              <span className="event-meta">
                <time>{new Date(event.timestamp).toLocaleTimeString()}</time>
                <span className={`level ${event.level}`}>{event.level}</span>
                <span>
                  {event.source} / {event.channel}
                </span>
              </span>
              <span className="event-message">{event.name}</span>
            </SelectableRow>
          );
        })}
      </div>
    </div>
  );
}
