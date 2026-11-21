import type { LogEvent } from '@bkb/protocol';
import { Field, TextField, SelectField } from './ui/Fields';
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
}
export function LogFilters({
  state,
  change,
  channels,
  sources,
  count,
  paused,
}: LogFiltersProps): React.JSX.Element {
  return (
    <div className="filter-bar">
      <Field className="search-label">
        Search logs
        <TextField
          type="search"
          maxLength={512}
          placeholder="Search messages, channels, or payloads"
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
      {sources.length > 1 && (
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
      )}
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
      <span className="event-count">
        {count} events{paused ? '; view paused' : ''}
      </span>
    </div>
  );
}

export function matchesLogFilter(event: LogEvent, state: LogFilterState): boolean {
  return (
    (state.level === 'all' || event.level === state.level) &&
    (state.sourceKind === 'all' || event.source === state.sourceKind) &&
    (state.channel === 'all' || event.channel === state.channel) &&
    `${event.name} ${event.channel} ${JSON.stringify(event.payload)}`
      .toLowerCase()
      .includes(state.query.toLowerCase())
  );
}
