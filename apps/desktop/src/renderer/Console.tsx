import { SetupLink } from './navigation';
import { Button } from './ui/Button';
import { ActionGroup, PanelHeader } from './ui/Layout';
import { InspectionPane } from './ui/InspectionPane';
import { useConsolePreferences } from './use-presentation';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { EventList, logEventKey } from './EventList';
import { LogEventDetail } from './LogEventDetail';
import { LogFilters, matchesLogFilter } from './LogFilters';
import type { LogFilterState } from './LogFilters';
import type { LogEvent, Project } from '@bkb/protocol';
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
  toolbar?: ReactNode;
  history?: ReactNode;
  clear?: () => void;
  logRequest?: LogRequest | undefined;
}
export function Console({
  events,
  project,
  report,
  scope,
  layer = 'console',
  toolbar,
  history,
  clear,
  logRequest,
}: ConsoleProps): React.JSX.Element {
  const [state, setState] = useConsolePreferences(scope);
  const [paused, setPaused] = useState<LogEvent[] | null>(null);
  const [group, setGroup] = useState(true);
  const retained = new Set(events.map(logEventKey));
  const source = (paused ?? events).filter(
    (event) =>
      retained.has(logEventKey(event)) && (layer === 'native') === (event.source === 'native'),
  );
  const change = (next: Partial<LogFilterState>): void =>
    setState((previous) => ({ ...previous, ...next, selectedId: '' }));
  const closeDetail = (): void => change({});
  useLogRequest(logRequest, change);
  const filtered = source.filter((event) => matchesLogFilter(event, state));
  const selected = filtered.find((event) => logEventKey(event) === state.selectedId);
  const title = layer === 'native' ? 'Native Logs' : 'Console';
  return (
    <section className="logs-view">
      <LogHeader
        title={title}
        paused={paused !== null}
        toggle={() => setPaused(paused ? null : source)}
        canClear={!!project && !!source.length}
        history={history}
        clear={
          clear
            ? () => {
                clear();
                setPaused(null);
                closeDetail();
              }
            : undefined
        }
      />
      {toolbar}
      <LogFilters
        state={state}
        change={change}
        channels={[...new Set(source.map((event) => event.channel))].sort()}
        sources={layer === 'native' ? ['native'] : ['sdk', 'runtime', 'metro']}
        count={filtered.length}
        paused={paused !== null}
        group={group}
        toggleGroup={() => setGroup(!group)}
      />
      <InspectionPane
        key={scope}
        scope={layer + ':' + scope}
        label={title}
        selectedId={state.selectedId}
        close={closeDetail}
        list={
          filtered.length ? (
            <EventList
              events={filtered}
              selectedId={state.selectedId}
              group={group}
              select={(event) =>
                setState((previous) => ({ ...previous, selectedId: logEventKey(event) }))
              }
            />
          ) : (
            <ConsoleEmpty query={state.query} native={layer === 'native'} />
          )
        }
        detail={<ConsoleDetail selected={selected} source={source} report={report} />}
      />
    </section>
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
  source,
  report,
}: {
  selected: LogEvent | undefined;
  source: LogEvent[];
  report: (message: string) => void;
}): React.JSX.Element {
  return selected ? (
    <LogEventDetail event={selected} events={source} report={report} />
  ) : (
    <p className="ui-inspection-unavailable" role="status">
      This event is no longer retained in this context.
    </p>
  );
}
function ConsoleEmpty({ query, native }: { query: string; native: boolean }): React.JSX.Element {
  return (
    <div className="empty-state">
      <h2>
        {query
          ? 'No matching events'
          : native
            ? 'Waiting for native process logs'
            : 'Waiting for application logs'}
      </h2>
      <p>
        {query
          ? 'Adjust your search or filters.'
          : native
            ? 'Verify the device binding above, then start native logs.'
            : 'No logs yet. Open the app with the BKB SDK, or attach Metro in Setup.'}
      </p>
      {!query && !native && <SetupLink />}
    </div>
  );
}

interface LogHeaderProps {
  title: string;
  paused: boolean;
  toggle: () => void;
  canClear: boolean;
  clear: (() => void) | undefined;
  history: ReactNode;
}
function LogHeader({
  title,
  paused,
  toggle,
  canClear,
  clear,
  history,
}: LogHeaderProps): React.JSX.Element {
  return (
    <PanelHeader>
      <div>
        <h1>{title}</h1>
      </div>
      <ActionGroup>
        {history}
        <Button onClick={toggle}>{paused ? 'Resume live' : 'Pause view'}</Button>
        {clear && (
          <Button variant="danger" disabled={!canClear} onClick={clear}>
            Clear scope
          </Button>
        )}
      </ActionGroup>
    </PanelHeader>
  );
}
