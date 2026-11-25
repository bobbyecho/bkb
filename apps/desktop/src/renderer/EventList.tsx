import { eventIdentity as logEventKey } from '@bkb/protocol';
import { useCopyText } from './use-copy-text';
export { logEventKey };
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode, RefObject } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import type { Virtualizer } from '@tanstack/react-virtual';
import type { LogEvent } from '@bkb/protocol';
import { SelectableRow } from './ui/SelectableRow';
import { Button } from './ui/Button';
import {
  LOG_LEVEL_LABEL,
  formatLogTime,
  groupLogItems,
  parseAnsi,
  payloadPreview,
} from './log-stream';
import type { LogItem } from './log-stream';
import { consoleRowText, isConsoleCall, sourceLabel } from './console-call';

function useAccordion(
  viewport: RefObject<HTMLDivElement | null>,
  selectedId: string,
  inline: boolean,
  select: (event: LogEvent) => void,
  close: () => void,
) {
  const [direction, setDirection] = useState<Direction>('down');
  // The row opened by the latest click (its detail adjusts the scroll once), and the current
  // selection as the detail's cleanup sees it.
  const fresh = useRef('');
  const selection = useRef(selectedId);
  selection.current = selectedId;
  // Closing the accordion hands the focus back to its row.
  const closeAndFocus = (): void => {
    const key = selection.current;
    close();
    requestAnimationFrame(() =>
      Array.from(viewport.current?.querySelectorAll<HTMLElement>('[data-inspection-key]') ?? [])
        .find((row) => row.dataset.inspectionKey === key)
        ?.focus({ preventScroll: true }),
    );
  };
  const choose = (event: LogEvent, row: HTMLElement): void => {
    const key = logEventKey(event);
    if (inline && key === selectedId) {
      closeAndFocus();
      return;
    }
    if (inline) {
      setDirection(directionFor(row, viewport.current));
      fresh.current = key;
    }
    select(event);
  };
  return { direction, fresh, selection, choose, closeAndFocus };
}

function AccordionRow({
  item,
  selectedId,
  accordion,
  viewport,
  inlineDetail,
}: {
  item: LogItem;
  selectedId: string;
  accordion: ReturnType<typeof useAccordion>;
  viewport: RefObject<HTMLDivElement | null>;
  inlineDetail: (() => ReactNode) | undefined;
}): React.JSX.Element {
  const key = logEventKey(item.event);
  const { direction } = accordion;
  const detail = inlineDetail && key === selectedId && (
    <InlineDetail
      direction={direction}
      viewport={viewport}
      fresh={accordion.fresh}
      selection={accordion.selection}
      itemKey={key}
      close={accordion.closeAndFocus}
    >
      {inlineDetail()}
    </InlineDetail>
  );
  return (
    <>
      {direction === 'up' && detail}
      <LogRow item={item} selected={key === selectedId} select={accordion.choose} />
      {direction === 'down' && detail}
    </>
  );
}

interface Props {
  events: LogEvent[];
  selectedId: string;
  select: (event: LogEvent) => void;
  close: () => void;
  // When given, the selected row opens its detail in place (an accordion) instead of the
  // parent showing a separate detail view.
  inlineDetail?: (() => ReactNode) | undefined;
}

type Direction = 'up' | 'down';

// Expand away from the nearer edge: a row in the lower half opens upward, so the detail has
// room and the row stays where the reader's pointer is.
function directionFor(row: HTMLElement, viewport: HTMLElement | null): Direction {
  if (!viewport) return 'down';
  const rect = row.getBoundingClientRect();
  const view = viewport.getBoundingClientRect();
  return rect.top + rect.height / 2 - view.top > view.height / 2 ? 'up' : 'down';
}

const ROW_ESTIMATE = 36;

export function EventList({
  events,
  selectedId,
  select,
  close,
  inlineDetail,
}: Props): React.JSX.Element {
  const viewport = useRef<HTMLDivElement>(null);
  const accordion = useAccordion(viewport, selectedId, inlineDetail !== undefined, select, close);
  const items = useMemo(() => groupLogItems(events), [events]);
  const itemKey = useCallback(
    (index: number) => (items[index] ? logEventKey(items[index].event) : index),
    [items],
  );
  const copy = useCopyText();
  const rows = useVirtualizer({
    count: items.length,
    getScrollElement: () => viewport.current,
    estimateSize: () => ROW_ESTIMATE,
    // A hidden list (narrow detail view) measures 0; keep the estimate until visible.
    measureElement: (element) => element.getBoundingClientRect().height || ROW_ESTIMATE,
    getItemKey: itemKey,
    overscan: 10,
  });
  const tail = useTailFollow(viewport, rows, items.length, !!inlineDetail && !!selectedId);
  useScrollResync(viewport);
  const renderRow = (item: LogItem): ReactNode => (
    <AccordionRow
      item={item}
      selectedId={selectedId}
      accordion={accordion}
      viewport={viewport}
      inlineDetail={inlineDetail}
    />
  );
  return (
    <div className="event-stream-frame">
      <div
        ref={viewport}
        className="event-stream"
        data-inspection-scroll
        aria-label="Captured events"
        onScroll={tail.track}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && inlineDetail && selectedId) accordion.closeAndFocus();
          else moveFocus(event, viewport, rows, items, copy);
        }}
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
                {renderRow(item)}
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

// A console call shows its first line, then its other arguments; other logs their name and
// a summary of the payload.
function rowText(event: LogEvent): { message: string; preview: string } {
  if (isConsoleCall(event)) return consoleRowText(event.payload);
  return { message: event.name, preview: payloadPreview(event.payload) };
}

function LogRow({
  item,
  selected,
  select,
}: {
  item: LogItem;
  selected: boolean;
  select: (event: LogEvent, row: HTMLElement) => void;
}): React.JSX.Element {
  const { event, count } = item;
  const duration =
    event.kind === 'span-end' && event.durationMs !== undefined
      ? `${Math.round(event.durationMs)} ms `
      : '';
  const { message, preview: rest } = rowText(event);
  const preview = duration + rest;
  return (
    <SelectableRow
      variant="log"
      className={`event-row log-row--${event.level}`}
      data-inspection-key={logEventKey(event)}
      selected={selected}
      onClick={(click) => select(event, click.currentTarget)}
    >
      <span className={`log-level ${event.level}`}>{LOG_LEVEL_LABEL[event.level]}</span>
      <time dateTime={new Date(event.timestamp).toISOString()}>
        {formatLogTime(event.timestamp)}
      </time>
      <span className="log-source">{sourceLabel(event)}</span>
      <span className="event-message">
        {parseAnsi(message).map((segment, index) => (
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
  holding: boolean,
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
    if (atBottom.current && !holding) jump();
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
  copy: (text: string, what: string) => void,
): void {
  const holder = (event.target as HTMLElement).closest<HTMLElement>('.event-item');
  if (!holder || event.metaKey || event.ctrlKey || event.altKey) return;
  const index = Number(holder.dataset.index);
  if (event.key === 'c') {
    const item = items[index];
    if (item) copy(JSON.stringify(item.event, null, 2), 'the event as JSON');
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

// The detail of the selected row, open in the list. When it opens above the row, the scroll
// position moves by its height so the row stays under the pointer.
function InlineDetail({
  direction,
  viewport,
  fresh,
  selection,
  itemKey,
  close,
  children,
}: {
  direction: Direction;
  viewport: RefObject<HTMLDivElement | null>;
  fresh: RefObject<string>;
  selection: RefObject<string>;
  itemKey: string;
  close: () => void;
  children: ReactNode;
}): React.JSX.Element {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = box.current;
    const scroller = viewport.current;
    if (!element || !scroller) return;
    // A detail that remounts because its row scrolled back into view must not move the scroll.
    let adjust = fresh.current === itemKey;
    fresh.current = '';
    let known = 0;
    const measure = (): void => {
      const height = element.getBoundingClientRect().height;
      if (adjust && direction === 'up') scrollWhenGrown(scroller, height - known);
      known = height;
      adjust = true;
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    element.scrollIntoView({ block: 'nearest' });
    return () => {
      observer.disconnect();
      // Closed or replaced (not merely scrolled out of the rendered window): give the space back.
      if (direction === 'up' && selection.current !== itemKey) scroller.scrollTop -= known;
    };
  }, [direction, itemKey, viewport, fresh, selection]);
  return (
    <div
      ref={box}
      className="event-inline"
      data-direction={direction}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          close();
        }
      }}
    >
      {children}
    </div>
  );
}

// The virtual list's total height catches up a frame or two after a row grows, and a scroll
// position past the old end is clamped; keep trying until the new position sticks.
function scrollWhenGrown(scroller: HTMLElement, delta: number): void {
  const target = scroller.scrollTop + delta;
  let frames = 0;
  const attempt = (): void => {
    scroller.scrollTop = target;
    if (delta > 0 && scroller.scrollTop < target - 1 && frames++ < 12)
      requestAnimationFrame(attempt);
  };
  requestAnimationFrame(attempt);
}
