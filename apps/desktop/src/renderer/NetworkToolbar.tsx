import { SelectField } from './ui/Fields';
import { SegmentedControl } from './ui/SegmentedControl';
import { ClearButton, PauseButton, Toolbar } from './ui/Toolbar';
import type { NetworkFilter, NetworkKind, NetworkSort } from './network-filter';
import type { CapturePause } from './use-capture-pause';

const KIND_LABELS: Array<{ value: NetworkKind; label: string; title: string }> = [
  { value: 'all', label: 'All', title: 'Every request, including native ones' },
  { value: 'fetch', label: 'Fetch/XHR', title: 'Requests made with fetch or XMLHttpRequest' },
  { value: 'image', label: 'Image', title: 'Requests that load an image' },
];

const SORTS: Array<{ value: NetworkSort; label: string }> = [
  { value: 'chronological', label: 'Oldest first' },
  { value: 'slowest', label: 'Slowest first' },
  { value: 'largest', label: 'Largest first' },
];

function sortOf(value: string): NetworkSort {
  return SORTS.find((sort) => sort.value === value)?.value ?? 'chronological';
}

export function NetworkToolbar({
  filter,
  change,
  counts,
  pause,
  canClear,
  clear,
}: {
  filter: NetworkFilter;
  change: (next: Partial<NetworkFilter>) => void;
  // Rows each type segment would show, from every row the runtime reported.
  counts: Record<NetworkKind, number>;
  pause: CapturePause;
  canClear: boolean;
  clear: () => void;
}): React.JSX.Element {
  return (
    <Toolbar
      search={{
        value: filter.query,
        onChange: (query) => change({ query }),
        label: 'Search requests',
        title: 'Filter by method or URL',
      }}
      segments={
        <SegmentedControl<NetworkKind>
          label="Request type"
          size="default"
          value={filter.kind}
          options={KIND_LABELS.map((kind) => ({
            ...kind,
            label: kind.label + ' (' + counts[kind.value] + ')',
          }))}
          onChange={(kind) => change({ kind })}
        />
      }
      selectCount={2}
      selects={
        <>
          <SelectField
            aria-label="Request status"
            value={filter.status}
            onChange={(event) =>
              change({ status: event.target.value === 'errors' ? 'errors' : 'all' })
            }
          >
            <option value="all">All requests</option>
            <option value="errors">Errors and failures</option>
          </SelectField>
          <SelectField
            aria-label="Sort requests"
            value={filter.sort}
            onChange={(event) => change({ sort: sortOf(event.target.value) })}
          >
            {SORTS.map((sort) => (
              <option key={sort.value} value={sort.value}>
                {sort.label}
              </option>
            ))}
          </SelectField>
        </>
      }
      actions={
        <>
          <PauseButton paused={pause.paused} onToggle={pause.toggle} />
          <ClearButton label="Clear requests" disabled={!canClear} onClick={clear} />
        </>
      }
    />
  );
}
