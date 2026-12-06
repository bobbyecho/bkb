import type { NetworkRow } from '@bkb/protocol';
import { formatBytes } from './network-body';
import { isFailure, rowSizeBytes } from './network-filter';
import { requestName } from './network-name';
import type { Tone } from './network-tone';
import { outcomeSentence, statusLabel, statusTone } from './network-tone';
import { requestType } from './network-type';

export interface Cell {
  text: string;
  // Says what the value measures, or why there is none.
  title?: string;
}

const MS_PER_SECOND = 1000;
const MS_PER_MINUTE = 60 * MS_PER_SECOND;

// Chrome's Time format: whole milliseconds under a second, then seconds with two decimals, then
// minutes.
export function formatDuration(ms: number): string {
  const whole = Math.round(ms);
  if (whole < MS_PER_SECOND) return whole + ' ms';
  if (ms < MS_PER_MINUTE) return (ms / MS_PER_SECOND).toFixed(2) + ' s';
  return (ms / MS_PER_MINUTE).toFixed(1) + ' min';
}

// The Size column. The number is the body the app read, never the size on the wire.
export function sizeCell(row: NetworkRow): Cell {
  const end = row.end;
  if (!end) return { text: '' };
  if (end.httpCache === 'cache')
    return { text: '(disk cache)', title: 'Answered from the HTTP cache without a request.' };
  const size = rowSizeBytes(row);
  if (size === undefined)
    return { text: '-', title: 'The collector did not report a size for this response.' };
  return {
    text: formatBytes(size),
    title: 'Body bytes the app read, not the size on the wire.',
  };
}

// The Time column: the whole request, as the collector measured it.
export function timeCell(row: NetworkRow): Cell {
  const end = row.end;
  if (!end) return { text: row.status === 'Disconnected' ? '-' : 'Pending' };
  if (end.durationMs === undefined)
    return { text: '-', title: 'The collector did not report a duration for this request.' };
  return {
    text: formatDuration(end.durationMs),
    title: 'Elapsed time as the collector measured it, not a DNS, TLS and server split.',
  };
}

export interface NetworkCells {
  // The whole URL: the tooltip of the name and the accessible name of the row's button.
  url: string;
  method: string;
  name: string;
  status: Cell & { tone: Tone };
  type: string;
  size: Cell;
  time: Cell;
  // The row is drawn in the error colour (a failed request or a 4xx or 5xx status).
  failed: boolean;
}

// Everything one row of the Network table shows.
export function networkCells(row: NetworkRow): NetworkCells {
  const event = row.start ?? row.latest;
  const title = outcomeSentence(row);
  return {
    url: event.url,
    method: event.method,
    name: requestName(event.url),
    status: { text: statusLabel(row), tone: statusTone(row), ...(title ? { title } : {}) },
    type: requestType(row),
    size: sizeCell(row),
    time: timeCell(row),
    failed: !!row.end && isFailure(row),
  };
}
