import { OpenSnippet } from './LogSource';
import { useCopyText } from './use-copy-text';
import { LOG_LEVEL_LABEL } from './log-stream';
import type { Device, LogEvent } from '@bkb/protocol';
import { CopyButton, DetailPanel } from './ui/DetailPanel';
import type { DetailFact } from './ui/DetailFacts';

export function LogEventDetail({
  event,
  device,
  close,
}: {
  event: LogEvent;
  device: Device | undefined;
  close: () => void;
}): React.JSX.Element {
  const copyText = useCopyText();
  // Only the log content, as shown below, not the event's metadata.
  const copy = (): void =>
    copyText(
      typeof event.payload === 'string' ? event.payload : JSON.stringify(event.payload, null, 2),
      'the log',
    );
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
              copy();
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
