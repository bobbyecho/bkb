import type { LogEvent } from '@bkb/protocol';
import { SelectField } from './ui/Fields';
import { ClearButton, PauseButton, Toolbar } from './ui/Toolbar';
import type { CapturePause } from './use-capture-pause';
import { matchesLogQuery, parseLogQuery } from './log-stream';
export interface LogFilterState {
  query: string;
  level: string;
  sourceKind: string;
  channel: string;
}
interface LogFiltersProps {
  state: LogFilterState;
  change: (next: Partial<LogFilterState>) => void;
  channels: string[];
  sources: string[];
  canClear: boolean;
  clear: () => void;
  pause?: (CapturePause & { disabled?: boolean }) | undefined;
}

// One compact toolbar: search and Clear always sit together; the selects share the row on a
// wide pane and fill the width below it (see .log-toolbar in styles.css).
export function LogFilters({
  state,
  change,
  channels,
  sources,
  canClear,
  clear,
  pause,
}: LogFiltersProps): React.JSX.Element {
  return (
    <Toolbar
      search={{
        value: state.query,
        onChange: (query) => change({ query }),
        label: 'Search logs',
        title: 'Search text, or level:error source:metro channel:name file:Screen',
      }}
      selectCount={sources.length > 1 ? 3 : 2}
      selects={
        <>
          <LevelSelect state={state} change={change} />
          {sources.length > 1 && <SourceSelect state={state} change={change} sources={sources} />}
          <ChannelSelect state={state} change={change} channels={channels} />
        </>
      }
      actions={
        <>
          {pause && (
            <PauseButton
              paused={pause.paused}
              disabled={pause.disabled ?? false}
              onToggle={pause.toggle}
            />
          )}
          <ClearButton label="Clear logs" disabled={!canClear} onClick={clear} />
        </>
      }
    />
  );
}

function LevelSelect({
  state,
  change,
}: Pick<LogFiltersProps, 'state' | 'change'>): React.JSX.Element {
  return (
    <SelectField
      aria-label="Level"
      value={state.level}
      onChange={(event) => change({ level: event.target.value })}
    >
      <option value="all">All levels</option>
      {['debug', 'info', 'warn', 'error'].map((level) => (
        <option key={level} value={level}>
          {level}
        </option>
      ))}
    </SelectField>
  );
}

function SourceSelect({
  state,
  change,
  sources,
}: Pick<LogFiltersProps, 'state' | 'change' | 'sources'>): React.JSX.Element {
  return (
    <SelectField
      aria-label="Log source"
      value={state.sourceKind}
      onChange={(event) => change({ sourceKind: event.target.value })}
    >
      <option value="all">All sources</option>
      {sources.map((source) => (
        <option key={source} value={source}>
          {source === 'sdk'
            ? 'Custom SDK'
            : source === 'runtime'
              ? 'JS runtime'
              : 'Metro build output'}
        </option>
      ))}
    </SelectField>
  );
}

function ChannelSelect({
  state,
  change,
  channels,
}: Pick<LogFiltersProps, 'state' | 'change' | 'channels'>): React.JSX.Element {
  return (
    <SelectField
      aria-label="Log channel"
      value={state.channel}
      onChange={(event) => change({ channel: event.target.value })}
    >
      <option value="all">All channels</option>
      {state.channel !== 'all' && !channels.includes(state.channel) && (
        <option value={state.channel}>Unavailable channel</option>
      )}
      {channels.map((channel) => (
        <option key={channel} value={channel}>
          {channel}
        </option>
      ))}
    </SelectField>
  );
}

export function isFiltered(state: LogFilterState): boolean {
  return (
    !!state.query || state.level !== 'all' || state.sourceKind !== 'all' || state.channel !== 'all'
  );
}

export function matchesLogFilter(event: LogEvent, state: LogFilterState): boolean {
  return (
    (state.level === 'all' || event.level === state.level) &&
    (state.sourceKind === 'all' || event.source === state.sourceKind) &&
    (state.channel === 'all' || event.channel === state.channel) &&
    matchesLogQuery(event, parseLogQuery(state.query))
  );
}
