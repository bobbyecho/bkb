import { useState } from 'react';
import { networkRows } from '@bkb/protocol';
import type { LogEvent, Target, NetworkRow } from '@bkb/protocol';
import { NetworkCoverage } from './NetworkCoverage';
import { NetworkDetail } from './NetworkDetail';
import { NetworkTable } from './NetworkTable';
import { NetworkToolbar } from './NetworkToolbar';
import { DEFAULT_NETWORK_FILTER, countKinds, filterRows } from './network-filter';
import type { NetworkFilter } from './network-filter';
import { Button } from './ui/Button';
import { EmptyState } from './ui/EmptyState';
import { DetailUnavailable } from './ui/DetailPanel';
import { InspectionPane } from './ui/InspectionPane';
import type { DetailControls } from './ui/InspectionPane';
import { FollowTail } from './ui/FollowTail';
import type { CapturePause } from './use-capture-pause';

export function Network({
  target,
  events,
  clear,
  pause,
}: {
  target: Target | undefined;
  events: LogEvent[];
  clear: () => void;
  pause: CapturePause;
}): React.JSX.Element {
  const [filter, setFilter] = useState<NetworkFilter>(DEFAULT_NETWORK_FILTER);
  const [selectedId, select] = useState('');
  const result = target
    ? networkRows(events, target)
    : { rows: [], coverage: undefined, unmatchedLoads: 0 };
  const rows = filterRows(result.rows, filter);
  const selected = rows.find((row) => row.id === selectedId);
  const change = (next: Partial<NetworkFilter>): void => {
    setFilter((previous) => ({ ...previous, ...next }));
    select('');
  };
  return (
    <section className="ui-tool-view network-view" aria-label="Network">
      <NetworkCoverage coverage={result.coverage} unmatchedLoads={result.unmatchedLoads} />
      <NetworkToolbar
        filter={filter}
        change={change}
        counts={countKinds(result.rows)}
        pause={pause}
        canClear={!!target && !!result.rows.length}
        clear={() => {
          select('');
          clear();
        }}
      />
      {!target || !rows.length ? (
        <NetworkEmpty
          filtered={!!result.rows.length}
          paused={pause.paused}
          reset={() => change({ query: '', status: 'all', kind: 'all' })}
        />
      ) : (
        <NetworkInspection
          target={target}
          rows={rows}
          selected={selected}
          selectedId={selectedId}
          select={select}
          follow={filter.sort === 'chronological'}
        />
      )}
    </section>
  );
}

// A wide pane shows the detail beside the list; a narrow one opens it in place under its row
// (the accordion of Console and AsyncStorage), so the list stays on screen.
function NetworkInspection({
  target,
  rows,
  selected,
  selectedId,
  select,
  follow,
}: {
  target: Target;
  rows: NetworkRow[];
  selected: NetworkRow | undefined;
  selectedId: string;
  select: (id: string) => void;
  follow: boolean;
}): React.JSX.Element {
  const close = (): void => select('');
  const detail = (controls: DetailControls): React.JSX.Element =>
    selected ? (
      <NetworkDetail row={selected} target={target} controls={controls} />
    ) : (
      <DetailUnavailable
        label="Request details"
        message="This request is no longer retained."
        controls={controls}
      />
    );
  return (
    <InspectionPane
      scope={'network:' + target.id + ':' + target.runtimeInstanceId}
      label="Network"
      selectedId={selected?.id ?? ''}
      close={close}
      inline
      list={({ wide }) => (
        <>
          <NetworkTable
            rows={rows}
            selectedId={selected?.id ?? ''}
            // Choosing the open row of the accordion closes it again.
            select={(id) => select(!wide && id === selectedId ? '' : id)}
            detail={wide ? undefined : () => detail({ close, wide: true, label: 'Network' })}
          />
          {/* While a row is open in place, new requests do not pull the list to the end. */}
          <FollowTail count={rows.length} active={follow && (wide || !selected)} />
        </>
      )}
      detail={detail}
    />
  );
}

function NetworkEmpty({
  filtered,
  paused,
  reset,
}: {
  filtered: boolean;
  paused: boolean;
  reset: () => void;
}): React.JSX.Element {
  if (filtered)
    return (
      <EmptyState
        icon="search"
        title="No matching requests"
        actions={<Button onClick={reset}>Clear search and filters</Button>}
      >
        Nothing in this view matches the search or the filters.
      </EmptyState>
    );
  return (
    <EmptyState icon="network" title="No requests yet">
      {paused
        ? 'Capture is paused. Press the play button to see new requests.'
        : 'Requests the app makes show up here as they happen.'}
    </EmptyState>
  );
}
