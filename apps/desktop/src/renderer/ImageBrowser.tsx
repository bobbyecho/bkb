import { InspectionPane } from './ui/InspectionPane';
import { createViewState } from './use-view-state';
import { useMemo } from 'react';
import type { ImageLoad, ImageSession } from '@bkb/protocol/images-workbench';
import { DataTable, TableAction } from './ui/DataTable';
import type { ReactNode } from 'react';
import { Button } from './ui/Button';
import { SelectField } from './ui/Fields';
import { PanelSection } from './ui/Layout';
import { EmptyState } from './ui/EmptyState';
import { Icon } from './ui/Icon';
import { InfoPopover } from './ui/InfoPopover';
import { ClearButton, PauseButton, Toolbar } from './ui/Toolbar';
import { FollowTail } from './ui/FollowTail';
import type { CapturePause } from './use-capture-pause';

const PAGE = 200;
const useImageBrowser = createViewState(() => ({
  search: '',
  sort: 'recent',
  selectedId: '',
  limit: PAGE,
}));

interface ImageBrowserProps {
  session: ImageSession;
  report: (error: string) => void;
  providers: ReactNode;
  pause: CapturePause;
  clear: () => void;
}

export function ImageBrowser({
  session,
  report,
  providers,
  pause,
  clear,
}: ImageBrowserProps): React.JSX.Element {
  const scope = JSON.stringify([
    session.scope.workspaceId,
    session.scope.targetId,
    session.provider.providerInstanceId,
  ]);
  const [state, setState] = useImageBrowser(scope);
  const { search, sort, selectedId, limit } = state;
  const select = (selectedId: string): void =>
    setState((previous) => ({ ...previous, selectedId }));
  const change = (next: Partial<typeof state>): void =>
    setState((previous) => ({ ...previous, limit: PAGE, ...next }));
  const counts = useMemo(() => {
    const result = new Map<string, number>();
    for (const load of session.loads) result.set(load.source, (result.get(load.source) ?? 0) + 1);
    return result;
  }, [session.loads]);
  const filtered = session.loads
    .filter((load) =>
      (load.source + ' ' + load.outcome).toLowerCase().includes(search.toLowerCase()),
    )
    .sort((left, right) => compareImageLoads(left, right, sort, counts));
  const selected = session.loads.find((load) => load.id === selectedId);
  // Oldest first reads like the Console: the newest load is at the end, which stays in view.
  const chronological = sort === 'recent';
  return (
    <>
      <ImageToolbar
        session={session}
        providers={providers}
        pause={pause}
        search={search}
        sort={sort}
        change={change}
        clear={clear}
      />
      {!filtered.length ? (
        <ImagesEmpty session={session} filtered={!!session.loads.length} />
      ) : (
        <InspectionPane
          key={scope}
          scope={'images:' + scope}
          label="Images"
          selectedId={selectedId}
          close={() => select('')}
          list={
            <>
              <ImageRows
                rows={chronological ? filtered.slice(-limit) : filtered.slice(0, limit)}
                more={filtered.length - limit}
                moreFirst={chronological}
                showMore={() => change({ limit: limit + PAGE })}
                selectedId={selectedId}
                select={select}
                counts={counts}
              />
              <FollowTail count={filtered.length} active={chronological} />
            </>
          }
          detail={
            selected ? (
              <ImageDetail load={selected} session={session} report={report} />
            ) : (
              <p className="ui-inspection-unavailable" role="status">
                This load is no longer retained in this provider.
              </p>
            )
          }
        />
      )}
    </>
  );
}

function ImageToolbar({
  session,
  providers,
  pause,
  search,
  sort,
  change,
  clear,
}: {
  session: ImageSession;
  providers: ReactNode;
  pause: CapturePause;
  search: string;
  sort: string;
  change: (next: { search?: string; sort?: string }) => void;
  clear: () => void;
}): React.JSX.Element {
  return (
    <Toolbar
      search={{
        value: search,
        onChange: (value) => change({ search: value }),
        label: 'Search images',
        maxLength: 256,
      }}
      selectCount={providers ? 2 : 1}
      selects={
        <>
          {providers}
          <SortSelect sort={sort} setSort={(value) => change({ sort: value })} />
        </>
      }
      actions={
        <>
          <ImageInfo session={session} />
          <PauseButton paused={pause.paused} onToggle={pause.toggle} />
          <ClearButton label="Clear images" disabled={!session.loads.length} onClick={clear} />
        </>
      }
    />
  );
}

function ImagesEmpty({
  session,
  filtered,
}: {
  session: ImageSession;
  filtered: boolean;
}): React.JSX.Element {
  if (filtered)
    return (
      <EmptyState icon="search" title="No matching images">
        Nothing in this view matches the search.
      </EmptyState>
    );
  return (
    <EmptyState icon="image" title="No images yet">
      {session.status === 'error'
        ? session.reason
        : 'Images the app loads show up here as they happen.'}
    </EmptyState>
  );
}

function ImageInfo({ session }: { session: ImageSession }): React.JSX.Element {
  return (
    <InfoPopover title="About image capture" label={<Icon name="info" />}>
      <p>{session.reason}</p>
      <p>
        {session.provider.instrumentation === 'babel-jsx'
          ? 'Configured Babel JSX capture covers transformed application files only. Dynamic createElement/require and dependency components are not observed.'
          : 'Explicit wrapper capture covers only components wrapped by the application.'}
      </p>
      <p>
        Coverage: {session.provider.coverage.join(', ')}. Fields are available only when observed.
        Retained loads: {session.loads.length}; evicted loads: {session.dropped}; missed events:{' '}
        {session.droppedEvents}. Repeated counts group retained loads by redacted source label;
        distinct signed URLs can share a label.
      </p>
    </InfoPopover>
  );
}

function SortSelect({
  sort,
  setSort,
}: {
  sort: string;
  setSort: (value: string) => void;
}): React.JSX.Element {
  return (
    <SelectField aria-label="Order" value={sort} onChange={(event) => setSort(event.target.value)}>
      <option value="recent">Oldest first</option>
      <option value="repeated">Most repeated</option>
      <option value="duration">Longest duration</option>
    </SelectField>
  );
}

function ImageDetail({
  load,
  session,
  report,
}: {
  load: ImageLoad;
  session: ImageSession;
  report: (error: string) => void;
}): React.JSX.Element {
  const openSource = async (): Promise<void> => {
    try {
      await window.bkb.openImageSource({
        targetId: session.scope.targetId,
        providerInstanceId: session.provider.providerInstanceId,
        loadId: load.id,
      });
    } catch (error) {
      report(error instanceof Error ? error.message : 'Unable to open image source.');
    }
  };
  return (
    <PanelSection>
      <h2>Image load details</h2>
      <ImageMeasurementFacts load={load} />
      <dl className="image-details">
        <dt>Source</dt>
        <dd>{load.source}</dd>
        <dt>Outcome</dt>
        <dd>
          {load.outcome}
          {load.reason ? ': ' + load.reason : ''}
        </dd>
        <dt>Natural dimensions</dt>
        <dd>
          {load.naturalSize
            ? `${load.naturalSize.width} × ${load.naturalSize.height}`
            : 'Unavailable'}
        </dd>
        <dt>Transferred bytes</dt>
        <dd>
          {load.loadedBytes === undefined
            ? 'Unavailable'
            : `${load.loadedBytes} / ${load.totalBytes ?? 'unknown'} bytes (provider progress)`}
        </dd>
        <dt>Cache</dt>
        <dd>{load.cache ?? 'Unavailable'}</dd>
        <dt>Thumbnail</dt>
        <dd>
          {load.thumbnail ? (
            <img
              className="image-thumbnail"
              src={load.thumbnail}
              width={128}
              height={128}
              alt="Captured image thumbnail"
            />
          ) : (
            'Unavailable. BKB does not fetch another image for a preview.'
          )}
        </dd>
        <dt>Instance / revision / load</dt>
        <dd>
          {load.instanceId} / {load.sourceRevision} / {load.id}
        </dd>
      </dl>
      <Button
        disabled={!load.sourceLocation}
        onClick={() => {
          void openSource();
        }}
      >
        Open image source
      </Button>
    </PanelSection>
  );
}

function ImageMeasurementFacts({ load }: { load: ImageLoad }): React.JSX.Element {
  const display = load.displaySize;
  const natural = load.naturalSize;
  const ratio = load.pixelRatio;
  const known = display && natural && ratio && display.width > 0 && display.height > 0;
  return (
    <dl className="image-details">
      <dt>Observed duration</dt>
      <dd>
        {load.durationMs === undefined
          ? 'Unavailable'
          : load.durationMs.toFixed(1) + ' ms / provider callback interval'}
      </dd>
      <dt>Display dimensions</dt>
      <dd>
        {display
          ? display.width + ' × ' + display.height + ' logical pixels / layout callback'
          : 'Unavailable before load completion'}
      </dd>
      <dt>Device pixel ratio</dt>
      <dd>{ratio === undefined ? 'Unavailable' : ratio + ' / app-reported'}</dd>
      <dt>Resolution coverage</dt>
      <dd>
        {known
          ? natural.width < display.width * ratio || natural.height < display.height * ratio
            ? 'Natural dimensions are smaller than display × device scale.'
            : 'Natural dimensions cover display × device scale.'
          : 'Unavailable without natural dimensions, display layout and device scale.'}
      </dd>
    </dl>
  );
}

function ImageRows({
  rows,
  more,
  moreFirst,
  showMore,
  selectedId,
  select,
  counts,
}: {
  rows: ImageLoad[];
  more: number;
  moreFirst: boolean;
  showMore: () => void;
  selectedId: string;
  select: (id: string) => void;
  counts: Map<string, number>;
}): React.JSX.Element {
  const showMoreButton = (
    <div className="ui-list-more">
      <Button onClick={showMore}>Show more ({more})</Button>
    </div>
  );
  return (
    <>
      {more > 0 && moreFirst && showMoreButton}
      <DataTable
        caption="Image loads"
        headers={['Source', 'Outcome', 'Duration', 'Retained loads']}
      >
        {rows.map((load) => (
          <tr key={load.id} aria-selected={selectedId === load.id}>
            <td className="ui-table-action-cell">
              <TableAction
                data-inspection-key={load.id}
                selected={selectedId === load.id}
                onClick={() => select(load.id)}
              >
                <span className="ui-media-label">
                  {load.thumbnail ? (
                    <img
                      className="image-thumbnail"
                      src={load.thumbnail}
                      width={64}
                      height={64}
                      alt=""
                    />
                  ) : (
                    <span className="muted" aria-hidden="true">
                      No preview
                    </span>
                  )}
                  <span>{load.source}</span>
                </span>
              </TableAction>
            </td>
            <td>{load.outcome}</td>
            <td>
              {load.durationMs === undefined ? 'Unavailable' : load.durationMs.toFixed(1) + ' ms'}
            </td>
            <td>{counts.get(load.source)}</td>
          </tr>
        ))}
      </DataTable>
      {more > 0 && !moreFirst && showMoreButton}
    </>
  );
}

function compareImageLoads(
  left: ImageLoad,
  right: ImageLoad,
  order: string,
  counts: Map<string, number>,
): number {
  if (order === 'duration') return (right.durationMs ?? -1) - (left.durationMs ?? -1);
  if (order === 'repeated')
    return (
      (counts.get(right.source) ?? 0) - (counts.get(left.source) ?? 0) ||
      right.startedAtUnixMs - left.startedAtUnixMs
    );
  return left.startedAtUnixMs - right.startedAtUnixMs;
}
