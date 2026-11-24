import { Fragment } from 'react';
import { OpenSnippet } from './LogSource';
import type { Device, LogEvent, JsonValue } from '@bkb/protocol';
import { Button, IconButton } from './ui/Button';
import { Icon } from './ui/Icon';
import { Disclosure } from './ui/Layout';
import { DataTable } from './ui/DataTable';
const LEVEL_LABEL = { debug: 'Debug', info: 'Info', warn: 'Warning', error: 'Error' } as const;

export function LogEventDetail({
  event,
  events,
  device,
  report,
  close,
  wide,
  backLabel,
}: {
  event: LogEvent;
  events: LogEvent[];
  device: Device | undefined;
  report: (message: string) => void;
  close: () => void;
  wide: boolean;
  backLabel: string;
}): React.JSX.Element {
  const copy = async (): Promise<void> => {
    try {
      // Only the log content, as shown below, not the event's metadata.
      await window.bkb.copyText(
        typeof event.payload === 'string' ? event.payload : JSON.stringify(event.payload, null, 2),
      );
    } catch (error) {
      report(error instanceof Error ? error.message : 'Copy failed.');
    }
  };
  return (
    <aside className="event-detail" aria-label="Selected event">
      <header className="detail-bar">
        {!wide && (
          <Button size="compact" onClick={close}>
            {backLabel}
          </Button>
        )}
        <span className={`detail-level log-level ${event.level}`}>{LEVEL_LABEL[event.level]}</span>
        <div className="detail-bar__actions">
          <Button
            size="compact"
            title="Copy the log content"
            onClick={() => {
              void copy();
            }}
          >
            <Icon name="copy" size={16} />
            Copy logs
          </Button>
          <OpenSnippet event={event} />
          {wide && (
            <IconButton label="Close details" variant="ghost" size="compact" onClick={close}>
              <Icon name="close" size={20} />
            </IconButton>
          )}
        </div>
      </header>
      <section className="detail-content" aria-label="Log content">
        <h3>{event.name}</h3>
        {event.kind === 'table' && Array.isArray(event.payload) ? (
          <SdkTable values={event.payload} />
        ) : event.kind.startsWith('span-') ? (
          <SdkSpan event={event} events={events} />
        ) : (
          <pre>
            {typeof event.payload === 'string'
              ? event.payload
              : JSON.stringify(event.payload, null, 2)}
          </pre>
        )}
        {event.kind !== 'log' && (
          <Disclosure label="Raw event payload">
            <pre>{JSON.stringify(event.payload, null, 2)}</pre>
          </Disclosure>
        )}
      </section>
      <EventMeta event={event} device={device} />
    </aside>
  );
}

function EventMeta({
  event,
  device,
}: {
  event: LogEvent;
  device: Device | undefined;
}): React.JSX.Element {
  const rows: Array<[string, string]> = [
    ['Channel', event.channel],
    ['Source', event.source],
    ...(device
      ? [
          ['Device', device.name + (device.osVersion ? ' · ' + device.osVersion : '')] as [
            string,
            string,
          ],
        ]
      : []),
    ...(event.processId ? [['Process', 'PID ' + event.processId] as [string, string]] : []),
  ];
  return (
    <dl className="detail-meta">
      {rows.map(([name, value]) => (
        <Fragment key={name}>
          <dt>{name}</dt>
          <dd>{value}</dd>
        </Fragment>
      ))}
    </dl>
  );
}
function SdkTable({ values }: { values: JsonValue[] }): React.JSX.Element {
  const rows = values.filter(
    (value): value is Record<string, JsonValue> =>
      value !== null && typeof value === 'object' && !Array.isArray(value),
  );
  const columns = [...new Set(rows.flatMap((row) => Object.keys(row)))].slice(0, 8);
  if (!columns.length) return <pre>{JSON.stringify(values, null, 2)}</pre>;
  return (
    <>
      <DataTable caption="SDK table" headers={columns} layout="equal">
        {rows.slice(0, 50).map((row, index) => (
          <tr key={index}>
            {columns.map((column) => (
              <td key={column}>
                {typeof row[column] === 'object'
                  ? JSON.stringify(row[column])
                  : String(row[column] ?? '')}
              </td>
            ))}
          </tr>
        ))}
      </DataTable>
      <p className="muted">
        Showing up to 50 rows and 8 columns; the raw payload preserves retained data.
      </p>
    </>
  );
}
function SdkSpan({ event, events }: { event: LogEvent; events: LogEvent[] }): React.JSX.Element {
  const related = events.filter(
    (entry) =>
      entry.targetId === event.targetId &&
      entry.runtimeInstanceId === event.runtimeInstanceId &&
      entry.spanId === event.spanId,
  );
  const start = related.find((entry) => entry.kind === 'span-start');
  const end = related.find((entry) => entry.kind === 'span-end');
  return (
    <>
      <dl>
        <dt>SDK span</dt>
        <dd className="code">{event.spanId}</dd>
        <dt>Retained outcome</dt>
        <dd>{end ? (end.level === 'error' ? 'Failed' : 'Completed') : 'No end retained'}</dd>
        <dt>Duration</dt>
        <dd>{end?.durationMs === undefined ? 'Unavailable' : end.durationMs.toFixed(2) + ' ms'}</dd>
      </dl>
      <h3>Start payload</h3>
      <pre>{start ? JSON.stringify(start.payload, null, 2) : 'Not retained'}</pre>
      <h3>End payload</h3>
      <pre>{end ? JSON.stringify(end.payload, null, 2) : 'Not retained'}</pre>
    </>
  );
}
