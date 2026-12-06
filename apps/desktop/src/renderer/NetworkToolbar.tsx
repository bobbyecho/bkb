import { SegmentedControl } from './ui/SegmentedControl';
import { ClearButton, OrderButton, PauseButton, Toolbar } from './ui/Toolbar';
import type { NetworkFilter, NetworkKind } from './network-filter';
import type { CapturePause } from './use-capture-pause';

const KIND_LABELS: Array<{ value: NetworkKind; label: string; title: string }> = [
  { value: 'all', label: 'All', title: 'Every request, including native ones' },
  { value: 'fetch', label: 'Fetch/XHR', title: 'Requests made with fetch or XMLHttpRequest' },
  { value: 'image', label: 'Image', title: 'Requests that load an image' },
];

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
  // Rows each type segment would show, from every listed row.
  counts: Record<NetworkKind, number>;
  pause: CapturePause;
  canClear: boolean;
  clear: () => void;
}): React.JSX.Element {
  const newestFirst = filter.order === 'newest-first';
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
      actions={
        <>
          <OrderButton
            newestFirst={newestFirst}
            onToggle={() => change({ order: newestFirst ? 'oldest-first' : 'newest-first' })}
          />
          <PauseButton paused={pause.paused} onToggle={pause.toggle} />
          <ClearButton label="Clear requests" disabled={!canClear} onClick={clear} />
        </>
      }
    />
  );
}
