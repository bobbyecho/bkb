import { LogSource } from './LogSource';
import { logEventKey } from './EventList';
import type { LogEvent, JsonValue } from '@bkb/protocol';
import { Button } from './ui/Button';
import { Disclosure } from './ui/Layout';
import { DataTable } from './ui/DataTable';
export function LogEventDetail({
  event,
  events,
  report,
}: {
  event: LogEvent;
  events: LogEvent[];
  report: (message: string) => void;
}): React.JSX.Element {
  const copy = async (): Promise<void> => {
    try {
      await window.bkb.copyText(JSON.stringify(event, null, 2));
    } catch (error) {
      report(error instanceof Error ? error.message : 'Copy failed.');
    }
  };
  return (
    <aside className="event-detail" aria-label="Selected event">
      <div className="detail-heading">
        <h2>Event details</h2>
        <Button
          onClick={() => {
            void copy();
          }}
        >
          Copy event
        </Button>
      </div>
      <dl>
        <dt>Channel</dt>
        <dd>{event.channel}</dd>
        <dt>Source</dt>
        <dd>{event.source}</dd>
        <dt>Level</dt>
        <dd>{event.level}</dd>
        <dt>Runtime</dt>
        <dd className="code path">{event.runtimeInstanceId}</dd>
        {event.deviceId && (
          <>
            <dt>Device</dt>
            <dd>{event.deviceId}</dd>
          </>
        )}
        {event.processId && (
          <>
            <dt>Process</dt>
            <dd>PID {event.processId}</dd>
          </>
        )}
      </dl>
      <LogSource key={logEventKey(event)} event={event} />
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
    </aside>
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
