import type { LogEvent } from '@bkb/protocol';
import { Field, TextField, SelectField } from './ui/Fields';
import { Button } from './ui/Button';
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
  count: number;
  paused: boolean;
  group: boolean;
  toggleGroup: () => void;
}
export function LogFilters({
  state,
  change,
  channels,
  sources,
  count,
  paused,
  group,
  toggleGroup,
}: LogFiltersProps): React.JSX.Element {
  return (
    <div className="filter-bar">
      <Field className="search-label">
        Search logs
        <TextField
          type="search"
          maxLength={512}
          placeholder="Search, or level:error source:metro channel:name file:Screen"
          value={state.query}
          onChange={(event) => change({ query: event.target.value })}
        />
      </Field>
      <Field>
        Level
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
      </Field>
      {sources.length > 1 && <SourceSelect state={state} change={change} sources={sources} />}
      <ChannelSelect state={state} change={change} channels={channels} />
      <Button size="compact" aria-pressed={group} onClick={toggleGroup}>
        Group repeats
      </Button>
      <span className="event-count">
        {count} events{paused ? '; view paused' : ''}
      </span>
    </div>
  );
}

function SourceSelect({
  state,
  change,
  sources,
}: Pick<LogFiltersProps, 'state' | 'change' | 'sources'>): React.JSX.Element {
  return (
    <Field>
      Source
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
    </Field>
  );
}

function ChannelSelect({
  state,
  change,
  channels,
}: Pick<LogFiltersProps, 'state' | 'change' | 'channels'>): React.JSX.Element {
  return (
    <Field>
      Channel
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
    </Field>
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
