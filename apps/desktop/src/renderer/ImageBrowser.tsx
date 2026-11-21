import { InspectionPane } from './ui/InspectionPane';
import { createViewState } from './use-view-state';
import { useMemo } from 'react';
import type { ImageLoad, ImageSession } from '@bkb/protocol/images-workbench';
import { DataTable, TableAction } from './ui/DataTable';
import { Button } from './ui/Button';
import { Field, SelectField, TextField } from './ui/Fields';
import { ActionGroup, PanelSection } from './ui/Layout';

const useImageBrowser = createViewState(() => ({
  search: '',
  sort: 'recent',
  selectedId: '',
  offset: 0,
}));
export function ImageBrowser({
  session,
  report,
}: {
  session: ImageSession;
  report: (error: string) => void;
}): React.JSX.Element {
  const scope = JSON.stringify([
    session.scope.workspaceId,
    session.scope.targetId,
    session.provider.providerInstanceId,
  ]);
  const [state, setState] = useImageBrowser(scope);
  const { search, sort, selectedId, offset } = state;
  const select = (selectedId: string): void =>
    setState((previous) => ({ ...previous, selectedId }));
  const setOffset = (offset: number): void => setState((previous) => ({ ...previous, offset }));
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
  const pageOffset = Math.min(offset, Math.max(0, Math.floor((filtered.length - 1) / 50) * 50));
  const page = filtered.slice(pageOffset, pageOffset + 50);
  const selected = session.loads.find((load) => load.id === selectedId);
  return (
    <>
      <ImageFilters
        search={search}
        sort={sort}
        setSearch={(value) => {
          setState((previous) => ({ ...previous, search: value, offset: 0 }));
        }}
        setSort={(value) => {
          setState((previous) => ({ ...previous, sort: value, offset: 0 }));
        }}
      />
      <InspectionPane
        key={scope}
        scope={'images:' + scope}
        label="Images"
        selectedId={selectedId}
        close={() => select('')}
        list={
          <>
            {' '}
            <ImageRows page={page} selectedId={selectedId} select={select} counts={counts} />
            <PanelSection>
              <ImagePaging
                pageOffset={pageOffset}
                total={filtered.length}
                pageLength={page.length}
                setOffset={setOffset}
              />
            </PanelSection>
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
    </>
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

function ImageFilters({
  search,
  sort,
  setSearch,
  setSort,
}: {
  search: string;
  sort: string;
  setSearch: (value: string) => void;
  setSort: (value: string) => void;
}): React.JSX.Element {
  return (
    <PanelSection>
      <ActionGroup>
        <Field>
          Search image loads
          <TextField
            maxLength={256}
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
            }}
          />
        </Field>
        <Field>
          Order
          <SelectField
            aria-label="Order"
            value={sort}
            onChange={(event) => {
              setSort(event.target.value);
            }}
          >
            <option value="recent">Most recent</option>
            <option value="repeated">Repeated load count</option>
            <option value="duration">Longest observed duration</option>
          </SelectField>
        </Field>
      </ActionGroup>
      <p>
        Repeated counts reflect retained loads grouped by redacted source label; distinct signed
        URLs or source candidates can share a label.
      </p>
    </PanelSection>
  );
}

function ImageRows({
  page,
  selectedId,
  select,
  counts,
}: {
  page: ImageLoad[];
  selectedId: string;
  select: (id: string) => void;
  counts: Map<string, number>;
}): React.JSX.Element {
  return (
    <DataTable caption="Image loads" headers={['Source', 'Outcome', 'Duration', 'Retained loads']}>
      {page.map((load) => (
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
  return right.startedAtUnixMs - left.startedAtUnixMs;
}

function ImagePaging({
  pageOffset,
  total,
  pageLength,
  setOffset,
}: {
  pageOffset: number;
  total: number;
  pageLength: number;
  setOffset: (offset: number) => void;
}): React.JSX.Element {
  return (
    <>
      {' '}
      <ActionGroup>
        <Button disabled={pageOffset === 0} onClick={() => setOffset(Math.max(0, pageOffset - 50))}>
          Previous image page
        </Button>
        <span>{total} retained matches</span>
        <Button
          disabled={pageOffset + pageLength >= total}
          onClick={() => setOffset(pageOffset + 50)}
        >
          Next image page
        </Button>
      </ActionGroup>
      {!pageLength && (
        <p>No image loads in this page. Start capture, then load images in the app.</p>
      )}
    </>
  );
}
