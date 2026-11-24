import type { CSSProperties } from 'react';
import type { LogEvent } from '@bkb/protocol';
import { TextField, SelectField } from './ui/Fields';
import { Button } from './ui/Button';
import { Icon } from './ui/Icon';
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
}: LogFiltersProps): React.JSX.Element {
  const selects = sources.length > 1 ? 3 : 2;
  return (
    <div
      className="log-toolbar"
      role="search"
      style={{ '--select-count': selects } as CSSProperties}
    >
      <TextField
        className="log-toolbar__search"
        type="search"
        maxLength={512}
        aria-label="Search logs"
        title="Search text, or level:error source:metro channel:name file:Screen"
        placeholder="Search logs"
        value={state.query}
        onChange={(event) => change({ query: event.target.value })}
      />
      <div className="log-toolbar__selects">
        <LevelSelect state={state} change={change} />
        {sources.length > 1 && <SourceSelect state={state} change={change} sources={sources} />}
        <ChannelSelect state={state} change={change} channels={channels} />
      </div>
      <Button
        className="log-toolbar__clear"
        variant="destructive"
        aria-label="Clear logs"
        title="Clear logs"
        disabled={!canClear}
        onClick={clear}
      >
        <Icon name="trash" size={20} />
        <span className="log-toolbar__clear-label">Clear logs</span>
      </Button>
    </div>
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
