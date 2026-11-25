import { OpenSnippet } from './LogSource';
import { useCopyText } from './use-copy-text';
import { LOG_LEVEL_LABEL, formatLogTime } from './log-stream';
import { consoleArguments, cutNotice, isConsoleCall, sourceLabel } from './console-call';
import type { ConsoleArgument, FullValueState } from './console-call';
import { useLogCopy, useLogValues } from './use-log-values';
import type { Device, JsonValue, LogEvent } from '@bkb/protocol';
import { CopyButton, DetailPanel } from './ui/DetailPanel';
import { ContentBox } from './ui/ContentBox';
import type { DetailFact } from './ui/DetailFacts';

// The SDK serialises an absent payload as the '[undefined]' marker.
function hasPayload(payload: JsonValue): boolean {
  return payload !== null && payload !== undefined && payload !== '[undefined]';
}

// A custom SDK log or a line of output: the name is the title, the payload shows below it.
function payloadText(payload: JsonValue): string {
  return typeof payload === 'string' ? payload : JSON.stringify(payload, null, 2);
}

interface DetailProps {
  event: LogEvent;
  device: Device | undefined;
  close: () => void;
}

// The header, the facts and the Copy and Jump actions every log detail has; `copyAll` copies
// everything the detail shows.
function LogFrame({
  event,
  device,
  close,
  copyAll,
  title,
  children,
}: DetailProps & {
  copyAll: () => void;
  title?: string;
  children: React.ReactNode;
}): React.JSX.Element {
  return (
    <DetailPanel
      label="Selected event"
      lead={<span className={`log-level ${event.level}`}>{LOG_LEVEL_LABEL[event.level]}</span>}
      actions={
        <>
          <CopyButton title="Copy the log content" label="Copy logs" onCopy={copyAll} />
          <OpenSnippet event={event} />
        </>
      }
      controls={{ close }}
      tone="plain"
      flush
      {...(title === undefined ? {} : { title })}
      facts={eventFacts(event, device)}
    >
      {children}
    </DetailPanel>
  );
}

export function LogEventDetail(props: DetailProps): React.JSX.Element {
  const { event } = props;
  return isConsoleCall(event) ? (
    <ConsoleCallDetail {...props} payload={event.payload} />
  ) : (
    <PlainLogDetail {...props} />
  );
}

function PlainLogDetail(props: DetailProps): React.JSX.Element {
  const { event } = props;
  const copyText = useCopyText();
  const shown = hasPayload(event.payload) ? payloadText(event.payload) : event.name;
  return (
    <LogFrame {...props} title={event.name} copyAll={() => copyText(shown, 'the log')}>
      {hasPayload(event.payload) && (
        <ContentBox label="Log payload" text={payloadText(event.payload)} />
      )}
    </LogFrame>
  );
}

// A console call: each argument in its own box. Cut arguments read their full text from the
// agent (up to 1 MB) and every box has its own Copy.
function ConsoleCallDetail({
  payload,
  ...props
}: DetailProps & { payload: JsonValue[] }): React.JSX.Element {
  const { texts, stateOf, reasonOf } = useLogValues(props.event, payload);
  const actions = useLogCopy(props.event, payload, texts);
  return (
    <LogFrame {...props} copyAll={actions.copyAll}>
      <div className="console-arguments">
        {consoleArguments(payload, texts).map((argument) => (
          <ConsoleArgumentBlock
            key={argument.position}
            argument={argument}
            state={stateOf(argument)}
            reason={reasonOf(argument)}
            copy={() => actions.copyArgument(argument.position)}
          />
        ))}
      </div>
    </LogFrame>
  );
}

// The first argument is the message and needs no label; later ones say which they are.
function ConsoleArgumentBlock({
  argument,
  state,
  reason,
  copy,
}: {
  argument: ConsoleArgument;
  state: FullValueState;
  reason: string;
  copy: () => void;
}): React.JSX.Element {
  const label = 'Argument ' + argument.position;
  const notice = cutNotice(argument, state, reason);
  return (
    <section className="console-argument" aria-label={label}>
      {argument.position > 1 && (
        <p className="console-argument__head">
          <span>{label}</span>
          <span className="console-argument__meta">{argument.kind}</span>
          <span className="console-argument__meta">{argument.size}</span>
        </p>
      )}
      <ContentBox
        label={label + ' text'}
        text={argument.text}
        copy={{
          label: argument.position === 1 ? 'Copy message' : 'Copy ' + label.toLowerCase(),
          onCopy: copy,
        }}
      >
        {notice && <p className="ui-content-box__notice">{notice}</p>}
      </ContentBox>
    </section>
  );
}

function deviceLabel(device: Device): string {
  const system = device.platform === 'android' ? 'Android' : 'iOS';
  return device.name + (device.osVersion ? `, ${system} ${device.osVersion}` : '');
}

function eventFacts(event: LogEvent, device: Device | undefined): DetailFact[] {
  return [
    { label: 'Time', value: formatLogTime(event.timestamp), mono: true },
    { label: 'Source', value: sourceLabel(event) },
    ...(device ? [{ label: 'Device', value: deviceLabel(device) }] : []),
    ...(event.processId ? [{ label: 'Process', value: 'PID ' + event.processId, mono: true }] : []),
  ];
}
