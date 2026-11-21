import { eventIdentity as logEventKey } from '@bkb/protocol';
export { logEventKey };
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, RefObject } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import type { Virtualizer } from '@tanstack/react-virtual';
import type { LogEvent } from '@bkb/protocol';
import { SelectableRow } from './ui/SelectableRow';
import { Button } from './ui/Button';
import { formatGap, formatLogTime, groupLogItems, parseAnsi, payloadPreview } from './log-stream';
import type { LogItem } from './log-stream';

interface Props {
  events: LogEvent[];
  selectedId: string;
  select: (event: LogEvent) => void;
  group: boolean;
}

const ROW_ESTIMATE = 28;
const LEVEL_LABEL = { debug: 'DBG', info: 'INF', warn: 'WRN', error: 'ERR' } as const;

export function EventList({ events, selectedId, select, group }: Props): React.JSX.Element {
  const viewport = useRef<HTMLDivElement>(null);
  const items = useMemo(() => groupLogItems(events, group), [events, group]);
  const itemKey = useCallback(
    (index: number) => (items[index] ? logEventKey(items[index].event) : index),
    [items],
  );
  const rows = useVirtualizer({
    count: items.length,
    getScrollElement: () => viewport.current,
    estimateSize: () => ROW_ESTIMATE,
    // A hidden list (narrow detail view) measures 0; keep the estimate until visible.
    measureElement: (element) => element.getBoundingClientRect().height || ROW_ESTIMATE,
    getItemKey: itemKey,
    overscan: 10,
  });
  const tail = useTailFollow(viewport, rows, items.length);
  useScrollResync(viewport);
  return (
    <div className="event-stream-frame">
      <div
        ref={viewport}
        className="event-stream"
        data-inspection-scroll
        aria-label="Captured events"
        onScroll={tail.track}
        onKeyDown={(event) => moveFocus(event, viewport, rows, items)}
      >
        <div className="event-spacer" style={{ height: rows.getTotalSize() }}>
          {rows.getVirtualItems().map((row) => {
            const item = items[row.index];
            if (!item) return null;
            return (
              <div
                key={row.key}
                ref={rows.measureElement}
                data-index={row.index}
                className="event-item"
                style={{ transform: `translateY(${row.start}px)` }}
              >
                {item.gapMs > 0 && (
                  <div className="log-gap" aria-hidden="true">
                    {formatGap(item.gapMs)}
                  </div>
                )}
                <LogRow
                  item={item}
                  selected={selectedId === logEventKey(item.event)}
                  select={select}
                />
              </div>
            );
          })}
        </div>
      </div>
      {tail.unseen > 0 && (
        <Button size="compact" className="log-jump" onClick={tail.jump}>
          {tail.unseen} new
        </Button>
      )}
    </div>
  );
}

function LogRow({
  item,
  selected,
  select,
}: {
  item: LogItem;
  selected: boolean;
  select: (event: LogEvent) => void;
}): React.JSX.Element {
  const { event, count } = item;
  const duration =
    event.kind === 'span-end' && event.durationMs !== undefined
      ? `${Math.round(event.durationMs)} ms `
      : '';
  const preview = duration + payloadPreview(event.payload);
  return (
    <SelectableRow
      variant="log"
      className={`event-row log-row--${event.level}`}
      data-inspection-key={logEventKey(event)}
      selected={selected}
      onClick={() => select(event)}
    >
      <span className={`log-level ${event.level}`}>{LEVEL_LABEL[event.level]}</span>
      <time dateTime={new Date(event.timestamp).toISOString()}>
        {formatLogTime(event.timestamp)}
      </time>
      <span className="log-source">{event.source}</span>
      <span className="log-channel">{event.channel}</span>
      <span className="event-message">
        {parseAnsi(event.name).map((segment, index) => (
          <span
            key={index}
            className={segment.tone ? 'ansi-' + segment.tone : undefined}
            data-bold={segment.bold || undefined}
          >
            {segment.text}
          </span>
        ))}
        {count > 1 && <span className="log-count"> ×{count}</span>}
        {preview && (
          <span className="log-preview" aria-hidden="true">
            {' '}
            {preview}
          </span>
        )}
      </span>
    </SelectableRow>
  );
}

// Keeps the newest row in view while the reader is at the bottom; otherwise counts new
// rows and offers a jump instead of moving the view.
function useTailFollow(
  viewport: RefObject<HTMLDivElement | null>,
  rows: Virtualizer<HTMLDivElement, Element>,
  count: number,
) {
  const atBottom = useRef(true);
  const previous = useRef(count);
  const [unseen, setUnseen] = useState(0);
  const jump = useCallback(() => {
    if (count) rows.scrollToIndex(count - 1, { align: 'end' });
    atBottom.current = true;
    setUnseen(0);
  }, [count, rows]);
  useLayoutEffect(() => {
    const frame = requestAnimationFrame(() => {
      if (viewport.current?.scrollTop === 0 && count) jump();
    });
    return () => cancelAnimationFrame(frame);
    // Only on mount: start at the newest row unless a saved position was restored.
  }, []);
  useLayoutEffect(() => {
    const added = count - previous.current;
    previous.current = count;
    if (added <= 0) return;
    if (atBottom.current) jump();
    else setUnseen((value) => value + added);
  }, [count, jump]);
  const track = (): void => {
    const element = viewport.current;
    if (!element) return;
    atBottom.current = element.scrollHeight - element.scrollTop - element.clientHeight < 8;
    if (atBottom.current) setUnseen(0);
  };
  return { unseen, jump, track };
}

// A scroll position restored while the list was hidden fires no scroll event, leaving the
// virtual window stale. Re-announce the position whenever the viewport changes size.
function useScrollResync(viewport: RefObject<HTMLDivElement | null>): void {
  useLayoutEffect(() => {
    const element = viewport.current;
    if (!element) return;
    const observer = new ResizeObserver(() => element.dispatchEvent(new Event('scroll')));
    observer.observe(element);
    return () => observer.disconnect();
  }, [viewport]);
}

// Up/Down or j/k move between rows; c copies the focused event as JSON.
function moveFocus(
  event: KeyboardEvent<HTMLDivElement>,
  viewport: RefObject<HTMLDivElement | null>,
  rows: Virtualizer<HTMLDivElement, Element>,
  items: LogItem[],
): void {
  const holder = (event.target as HTMLElement).closest<HTMLElement>('.event-item');
  if (!holder || event.metaKey || event.ctrlKey || event.altKey) return;
  const index = Number(holder.dataset.index);
  if (event.key === 'c') {
    const item = items[index];
    if (item) void window.bkb.copyText(JSON.stringify(item.event, null, 2)).catch(() => {});
    return;
  }
  const step = { ArrowDown: 1, j: 1, ArrowUp: -1, k: -1 }[event.key];
  if (!step) return;
  event.preventDefault();
  const next = Math.min(items.length - 1, Math.max(0, index + step));
  rows.scrollToIndex(next);
  requestAnimationFrame(() =>
    viewport.current?.querySelector<HTMLElement>(`[data-index="${next}"] .event-row`)?.focus(),
  );
}
