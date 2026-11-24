import { Fragment } from 'react';
import { OpenSnippet } from './LogSource';
import { LOG_LEVEL_LABEL } from './log-stream';
import type { Device, LogEvent } from '@bkb/protocol';
import { CopyButton, DetailPanel } from './ui/DetailPanel';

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
    <DetailPanel
      label="Selected event"
      lead={
        <span className={`detail-level log-level ${event.level}`}>
          {LOG_LEVEL_LABEL[event.level]}
        </span>
      }
      actions={
        <>
          <CopyButton
            title="Copy the log content"
            label="Copy logs"
            onCopy={() => {
              void copy();
            }}
          />
          <OpenSnippet event={event} />
        </>
      }
      close={close}
      title={event.name}
      footer={<EventMeta event={event} device={device} />}
    >
      <pre>
        {typeof event.payload === 'string' ? event.payload : JSON.stringify(event.payload, null, 2)}
      </pre>
    </DetailPanel>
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
