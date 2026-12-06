import { useState } from 'react';
import type { ReactNode } from 'react';
import { networkRows } from '@bkb/protocol';
import type { LogEvent, Target, NetworkRow } from '@bkb/protocol';
import { CoverageNotes, coverageNotes } from './NetworkCoverage';
import { NetworkDetail } from './NetworkDetail';
import { NetworkTable } from './NetworkTable';
import { NetworkToolbar } from './NetworkToolbar';
import { DEFAULT_NETWORK_FILTER, countKinds, filterRows, isDevServerRow } from './network-filter';
import type { NetworkFilter } from './network-filter';
import { Button } from './ui/Button';
import { EmptyState } from './ui/EmptyState';
import { DetailUnavailable } from './ui/DetailPanel';
import { InspectionPane } from './ui/InspectionPane';
import type { DetailControls } from './ui/InspectionPane';
import { FollowTail } from './ui/FollowTail';
import { StatusNote } from './ui/StatusNote';
import type { CapturePause } from './use-capture-pause';

// The app's requests for the selected runtime, without the ones React Native's developer tools
// send to Metro, and what the toolbar's info button says about capture.
function listedRequests(
  events: LogEvent[],
  target: Target | undefined,
): { rows: NetworkRow[]; notes: string[] } {
  if (!target) return { rows: [], notes: [] };
  const result = networkRows(events, target);
  const rows = result.rows.filter((row) => !isDevServerRow(row, target.bundleOrigin));
  const notes = coverageNotes({
    coverage: result.coverage,
    unmatchedLoads: result.unmatchedLoads,
    devServerRequests: result.rows.length - rows.length,
    bundleOrigin: target.bundleOrigin,
  });
  return { rows, notes };
}

export function Network({
  target,
  events,
  clear,
  pause,
  connect,
}: {
  target: Target | undefined;
  events: LogEvent[];
  clear: () => void;
  pause: CapturePause;
  // The header's Connect button, offered again while no app is running.
  connect: ReactNode;
}): React.JSX.Element {
  const [filter, setFilter] = useState<NetworkFilter>(DEFAULT_NETWORK_FILTER);
  const [selectedId, select] = useState('');
  const listed = listedRequests(events, target);
  const rows = filterRows(listed.rows, filter);
  const change = (next: Partial<NetworkFilter>): void => {
    setFilter((previous) => ({ ...previous, ...next }));
    select('');
  };
  const running = target?.status === 'connected';
  return (
    <section className="ui-tool-view network-view" aria-label="Network">
      <NetworkToolbar
        filter={filter}
        change={change}
        counts={countKinds(listed.rows)}
        coverage={listed.notes.length ? <CoverageNotes notes={listed.notes} /> : null}
        pause={pause}
        canClear={!!target && !!listed.rows.length}
        clear={() => {
          select('');
          clear();
        }}
      />
      {target && !running && listed.rows.length > 0 && (
        <StatusNote role="status">
          The app is not running. These requests are from its last run.
        </StatusNote>
      )}
      {!target || !rows.length ? (
        <NetworkEmpty
          state={emptyState(target, listed.rows.length > 0)}
          paused={pause.paused}
          connect={connect}
          reset={() => change({ query: '', kind: 'all' })}
        />
      ) : (
        <NetworkInspection
          target={target}
          rows={rows}
          selected={rows.find((row) => row.id === selectedId)}
          selectedId={selectedId}
          select={select}
          follow={filter.order === 'oldest-first'}
        />
      )}
    </section>
  );
}

// A wide pane shows the detail beside the list, which then keeps only Name and Status as in
// Chrome; a narrow one opens it in place under its row (the accordion of Console and
// AsyncStorage), so the list stays on screen.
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
            condensed={wide && !!selected}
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

type EmptyKind = 'no-app' | 'stopped' | 'filtered' | 'empty';

// Why the list is empty. A stopped app with requests from its last run still lists them.
function emptyState(target: Target | undefined, hasRequests: boolean): EmptyKind {
  if (!target) return 'no-app';
  if (target.status !== 'connected' && !hasRequests) return 'stopped';
  return hasRequests ? 'filtered' : 'empty';
}

function NetworkEmpty({
  state,
  paused,
  connect,
  reset,
}: {
  state: EmptyKind;
  paused: boolean;
  connect: ReactNode;
  reset: () => void;
}): React.JSX.Element {
  if (state === 'no-app' || state === 'stopped')
    return (
      <EmptyState
        icon="network"
        title={state === 'no-app' ? 'No app connected' : 'The app is not running'}
        actions={connect}
      >
        Requests show up here while the development build runs. Connect opens it on the selected
        device.
      </EmptyState>
    );
  if (state === 'filtered')
    return (
      <EmptyState
        icon="search"
        title="No matching requests"
        actions={<Button onClick={reset}>Clear search and filter</Button>}
      >
        Nothing in this view matches the search or the request type.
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
