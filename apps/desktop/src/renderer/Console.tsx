import { Button } from './ui/Button';
import { EmptyState } from './ui/EmptyState';
import { InspectionPane } from './ui/InspectionPane';
import { useConsolePreferences } from './use-presentation';
import type { ConsoleState } from './use-presentation';
import type { CapturePause } from './use-capture-pause';
import { useEffect, useReducer } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { EventList, logEventKey } from './EventList';
import { LogEventDetail } from './LogEventDetail';
import { LogFilters, isFiltered, matchesLogFilter } from './LogFilters';
import { clearLogView, hiddenLogKeys } from './log-clear';
import type { LogFilterState } from './LogFilters';
import type { Device, LogEvent, Project } from '@bkb/protocol';
// A search requested from elsewhere, such as the inspector's "Search logs for <file>" link.
export interface LogRequest {
  query: string;
  nonce: number;
}
interface ConsoleProps {
  scope: string;
  events: LogEvent[];
  project: Project | undefined;
  report: (message: string) => void;
  layer?: 'console' | 'native';
  emptyNote?: string | undefined;
  pause?: CapturePause & { disabled?: boolean };
  devices?: Device[];
  logRequest?: LogRequest | undefined;
}
export function Console({
  events,
  project,
  report,
  scope,
  layer = 'console',
  emptyNote,
  pause,
  devices = [],
  logRequest,
}: ConsoleProps): React.JSX.Element {
  const [state, setState] = useConsolePreferences(scope);
  const viewKey = layer + ':' + scope;
  const [, redraw] = useReducer((count: number) => count + 1, 0);
  const layerEvents = events.filter(
    (event) => (layer === 'native') === (event.source === 'native'),
  );
  const hidden = hiddenLogKeys(viewKey);
  const source = layerEvents.filter((event) => !hidden.has(logEventKey(event)));
  const change = (next: Partial<LogFilterState>): void =>
    setState((previous) => ({ ...previous, ...next, selectedId: '' }));
  const closeDetail = (): void => change({});
  useLogRequest(logRequest, change);
  const filtered = source.filter((event) => matchesLogFilter(event, state));
  const selected = filtered.find((event) => logEventKey(event) === state.selectedId);
  const title = layer === 'native' ? 'Native Logs' : 'Console';
  const renderDetail = (close: () => void): React.JSX.Element => (
    <ConsoleDetail selected={selected} devices={devices} report={report} close={close} />
  );
  return (
    <section className="ui-tool-view logs-view" aria-label={title}>
      <LogFilters
        state={state}
        change={change}
        channels={[...new Set(source.map((event) => event.channel))].sort()}
        sources={layer === 'native' ? ['native'] : ['sdk', 'runtime', 'metro']}
        pause={pause}
        canClear={!!project && !!source.length}
        clear={() => {
          clearLogView(viewKey, layerEvents);
          closeDetail();
          redraw();
        }}
      />
      <InspectionPane
        key={scope}
        scope={layer + ':' + scope}
        label={title}
        selectedId={state.selectedId}
        close={closeDetail}
        inline
        list={({ wide }) => (
          <ConsoleList
            wide={wide}
            filtered={filtered}
            state={state}
            setState={setState}
            change={change}
            native={layer === 'native'}
            emptyNote={emptyNote}
            detail={() => renderDetail(closeDetail)}
          />
        )}
        detail={({ close }) => renderDetail(close)}
      />
    </section>
  );
}
function ConsoleList({
  wide,
  filtered,
  state,
  setState,
  change,
  native,
  emptyNote,
  detail,
}: {
  wide: boolean;
  filtered: LogEvent[];
  state: ConsoleState;
  setState: Dispatch<SetStateAction<ConsoleState>>;
  change: (next: Partial<LogFilterState>) => void;
  native: boolean;
  emptyNote: string | undefined;
  detail: () => React.JSX.Element;
}): React.JSX.Element {
  if (!filtered.length)
    return (
      <ConsoleEmpty
        filtered={isFiltered(state)}
        native={native}
        note={emptyNote}
        reset={() => change({ query: '', level: 'all', sourceKind: 'all', channel: 'all' })}
      />
    );
  return (
    <EventList
      events={filtered}
      selectedId={state.selectedId}
      select={(event) => setState((previous) => ({ ...previous, selectedId: logEventKey(event) }))}
      close={() => change({})}
      inlineDetail={wide ? undefined : detail}
    />
  );
}

// Applies each external search request once, identified by its nonce.
function useLogRequest(
  request: LogRequest | undefined,
  change: (next: Partial<LogFilterState>) => void,
): void {
  useEffect(() => {
    if (request) change({ query: request.query });
  }, [request?.nonce]);
}

function ConsoleDetail({
  selected,
  devices,
  report,
  close,
}: {
  selected: LogEvent | undefined;
  devices: Device[];
  report: (message: string) => void;
  close: () => void;
}): React.JSX.Element {
  return selected ? (
    <LogEventDetail
      event={selected}
      device={devices.find((device) => device.id === selected.deviceId)}
      report={report}
      close={close}
    />
  ) : (
    <p className="ui-inspection-unavailable" role="status">
      This event is no longer retained in this context.
    </p>
  );
}
function ConsoleEmpty({
  filtered,
  native,
  note,
  reset,
}: {
  filtered: boolean;
  native: boolean;
  note: string | undefined;
  reset: () => void;
}): React.JSX.Element {
  if (filtered)
    return (
      <EmptyState
        icon="search"
        title="No matching logs"
        actions={<Button onClick={reset}>Clear search and filters</Button>}
      >
        Nothing in this view matches the search or the level, source and channel filters.
      </EmptyState>
    );
  if (native)
    return (
      <EmptyState icon="terminal" title="No native logs yet">
        {note ?? "Output from the app's process appears here."}
      </EmptyState>
    );
  if (note)
    return (
      <EmptyState icon="terminal" title="No logs yet">
        {note}
      </EmptyState>
    );
  return (
    <EmptyState icon="terminal" title="No logs yet">
      <p>Run the app on a device and its logs show up here as they happen.</p>
      <ol>
        <li>
          Press <strong>Connect</strong> in the header to start Metro and open the app.
        </li>
        <li>Or attach a Metro you already run from the Setup guide.</li>
      </ol>
    </EmptyState>
  );
}
