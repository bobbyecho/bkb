import { OpenSnippet } from './LogSource';
import { LOG_LEVEL_LABEL } from './log-stream';
import type { Device, LogEvent } from '@bkb/protocol';
import { CopyButton, DetailPanel } from './ui/DetailPanel';
import type { DetailFact } from './ui/DetailFacts';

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
      lead={<span className={`log-level ${event.level}`}>{LOG_LEVEL_LABEL[event.level]}</span>}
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
      controls={{ close }}
      title={event.name}
      factsAt="footer"
      facts={eventFacts(event, device)}
    >
      <pre>
        {typeof event.payload === 'string' ? event.payload : JSON.stringify(event.payload, null, 2)}
      </pre>
    </DetailPanel>
  );
}

function eventFacts(event: LogEvent, device: Device | undefined): DetailFact[] {
  return [
    { label: 'Channel', value: event.channel },
    { label: 'Source', value: event.source },
    ...(device
      ? [
          {
            label: 'Device',
            value: device.name + (device.osVersion ? ' · ' + device.osVersion : ''),
          },
        ]
      : []),
    ...(event.processId ? [{ label: 'Process', value: 'PID ' + event.processId, mono: true }] : []),
  ];
}
