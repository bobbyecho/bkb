import { getAssetComparisonProblem } from '@bkb/protocol/assets-workbench';
import { bytesLabel } from './AssetSummary';
import { InspectionPane } from './ui/InspectionPane';
import { DetailUnavailable } from './ui/DetailPanel';
import { createViewState } from './use-view-state';
import { useMemo, useState } from 'react';
import type { AssetQuery, AssetRow, AssetSnapshot } from '@bkb/protocol/assets-workbench';
import { Field, SelectField, TextField } from './ui/Fields';
import { PanelSection, FieldGrid } from './ui/Layout';
import { AssetDetail } from './AssetSummary';
import { AssetEntries } from './AssetEntries';

const useAssetBrowserState = createViewState<Filters & { selectedId: string }>(() => ({
  baselineId: '',
  mode: 'module',
  search: '',
  selectedId: '',
}));
type Filters = { baselineId: string; mode: AssetQuery['mode']; search: string };
function AssetFilters({
  filters,
  snapshots,
  change,
}: {
  filters: Filters;
  snapshots: AssetSnapshot[];
  change: (value: Filters) => void;
}): React.JSX.Element {
  return (
    <PanelSection>
      <h2>Browse and compare</h2>
      <FieldGrid>
        <Field>
          Baseline snapshot
          <SelectField
            value={filters.baselineId}
            onChange={(event) =>
              change({
                ...filters,
                baselineId: event.target.value,
                mode: !event.target.value && filters.mode === 'changes' ? 'module' : filters.mode,
              })
            }
          >
            <option value="">No comparison</option>
            {filters.baselineId && !snapshots.some((entry) => entry.id === filters.baselineId) && (
              <option value={filters.baselineId}>Unavailable baseline</option>
            )}
            {snapshots.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {entry.build.label} / {entry.id.slice(0, 8)}
              </option>
            ))}
          </SelectField>
        </Field>
        <Field>
          Entry category
          <SelectField
            value={filters.mode}
            onChange={(event) => {
              const mode = event.target.value;
              if (mode === 'module' || mode === 'package' || mode === 'asset' || mode === 'changes')
                change({ ...filters, mode });
            }}
          >
            <option value="module">Modules</option>
            <option value="package">Packages</option>
            <option value="asset">Included assets</option>
            <option value="changes" disabled={!filters.baselineId}>
              Changes
            </option>
          </SelectField>
        </Field>
        <Field>
          Search asset entries
          <TextField
            type="search"
            value={filters.search}
            onChange={(event) => change({ ...filters, search: event.target.value })}
          />
        </Field>
      </FieldGrid>
    </PanelSection>
  );
}
interface AssetBrowserProps {
  workspaceId: string;
  snapshot: AssetSnapshot;
  snapshots: AssetSnapshot[];
  operate: (operation: () => Promise<unknown>) => Promise<void>;
  initialMode?: AssetQuery['mode'];
}
export function AssetBrowser({
  workspaceId,
  snapshot,
  snapshots,
  operate,
  initialMode = 'module',
}: AssetBrowserProps): React.JSX.Element {
  const [filters, setFilters] = useBrowserFilters(workspaceId, snapshot.id, initialMode);
  const [rows, setRows] = useState<AssetRow[]>();
  const detail = rows?.find((row) => row.id === filters.selectedId);
  const close = (): void => setFilters((previous) => ({ ...previous, selectedId: '' }));
  const query = useAssetQuery(workspaceId, snapshot.id, filters);
  const baseline = snapshots.find((entry) => entry.id === filters.baselineId);
  const problem = filters.baselineId
    ? baseline
      ? getAssetComparisonProblem(snapshot, baseline)
      : 'Baseline snapshot is unavailable.'
    : null;
  return (
    <>
      <AssetFilters
        filters={filters}
        snapshots={snapshots.filter((entry) => entry.id !== snapshot.id)}
        change={(next) => {
          setFilters({ ...next, selectedId: '' });
          setRows(undefined);
        }}
      />
      {problem ? (
        <PanelSection>
          <p role="alert">{problem}</p>
        </PanelSection>
      ) : (
        <>
          {baseline && <ComparisonTotals current={snapshot} baseline={baseline} />}
          <InspectionPane
            key={JSON.stringify(query)}
            scope={'assets:' + JSON.stringify(query)}
            label="Assets"
            listReady={rows !== undefined}
            selectedId={filters.selectedId}
            close={close}
            list={
              <AssetEntries
                query={query}
                selectedId={filters.selectedId}
                onRows={setRows}
                select={(row) => setFilters((previous) => ({ ...previous, selectedId: row.id }))}
              />
            }
            detail={(controls) =>
              detail ? (
                <AssetDetail
                  row={detail}
                  controls={controls}
                  openSource={() => {
                    void operate(() =>
                      window.bkb.assets.openSource(workspaceId, snapshot.id, detail.id),
                    );
                  }}
                />
              ) : (
                <DetailUnavailable
                  label="Selected asset entry"
                  message={
                    rows
                      ? 'This entry is no longer available in the current page.'
                      : 'Loading selected entry…'
                  }
                  controls={controls}
                />
              )
            }
          />
        </>
      )}
    </>
  );
}

function useBrowserFilters(
  workspaceId: string,
  snapshotId: string,
  mode: AssetQuery['mode'],
): ReturnType<typeof useAssetBrowserState> {
  return useAssetBrowserState(workspaceId + ':' + snapshotId + ':' + mode, {
    mode,
    baselineId: '',
    search: '',
    selectedId: '',
  });
}

function ComparisonTotals({
  current,
  baseline,
}: {
  current: AssetSnapshot;
  baseline: AssetSnapshot;
}): React.JSX.Element {
  const firstAssets = current.summary.shippedAssetBytes;
  const secondAssets = baseline.summary.shippedAssetBytes;
  const assetDelta =
    firstAssets !== undefined && secondAssets !== undefined
      ? firstAssets - secondAssets
      : undefined;
  return (
    <PanelSection>
      <h2>Snapshot deltas</h2>
      <dl>
        <dt>Bundle file delta</dt>
        <dd>{bytesLabel(current.summary.bundleBytes - baseline.summary.bundleBytes)}</dd>
        <dt>Included asset bytes delta</dt>
        <dd>{bytesLabel(assetDelta)}</dd>
      </dl>
    </PanelSection>
  );
}

function useAssetQuery(workspaceId: string, snapshotId: string, filters: Filters): AssetQuery {
  return useMemo<AssetQuery>(
    () => ({
      workspaceId,
      snapshotId: snapshotId,
      mode: filters.mode,
      search: filters.search,
      offset: 0,
      ...(filters.baselineId ? { baselineId: filters.baselineId } : {}),
    }),
    [workspaceId, snapshotId, filters.baselineId, filters.mode, filters.search],
  );
}
