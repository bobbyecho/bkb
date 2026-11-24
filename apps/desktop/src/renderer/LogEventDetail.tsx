import { Fragment } from 'react';
import { OpenSnippet } from './LogSource';
import { LOG_LEVEL_LABEL } from './log-stream';
import type { Device, LogEvent } from '@bkb/protocol';
import { Button, IconButton } from './ui/Button';
import { Icon } from './ui/Icon';

export function LogEventDetail({
  event,
  device,
  report,
  close,
}: {
  event: LogEvent;
  device: Device | undefined;
  report: (message: string) => void;
  close: () => void;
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
        <span className={`detail-level log-level ${event.level}`}>
          {LOG_LEVEL_LABEL[event.level]}
        </span>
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
          <IconButton label="Close details" variant="ghost" size="compact" onClick={close}>
            <Icon name="close" size={20} />
          </IconButton>
        </div>
      </header>
      <section className="detail-content" aria-label="Log content">
        <h3>{event.name}</h3>
        <pre>
          {typeof event.payload === 'string'
            ? event.payload
            : JSON.stringify(event.payload, null, 2)}
        </pre>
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
