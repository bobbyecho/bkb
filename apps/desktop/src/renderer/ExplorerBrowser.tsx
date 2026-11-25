import type { ExplorerEntry, ExplorerSummary } from '@bkb/protocol/asset-explorer';
import { useExplorerEntries } from './use-asset-explorer';
import type { ExplorerPresentation } from './use-asset-explorer';
import { createViewState } from './use-view-state';
import { ExplorerDetail } from './ExplorerDetail';
import { ExplorerFilters, ExplorerList } from './ExplorerList';
import { InspectionPane } from './ui/InspectionPane';
import { DetailUnavailable } from './ui/DetailPanel';

const useExplorerPresentation = createViewState<ExplorerPresentation>(() => ({
  search: '',
  kind: 'all',
  size: 'all',
  order: 'size',
  offset: 0,
  selectedId: '',
}));
export function ExplorerBrowser({
  workspaceId,
  inventory,
}: {
  workspaceId: string;
  inventory: ExplorerSummary;
}): React.JSX.Element {
  const { entries, loading, error } = useExplorerEntries(workspaceId, inventory);
  const [state, setState] = useExplorerPresentation(workspaceId + ':' + inventory.id);
  const change = (next: Partial<ExplorerPresentation>): void =>
    setState((previous) => ({ ...previous, ...next }));
  const filter = (next: Partial<ExplorerPresentation>): void => change({ ...next, offset: 0 });
  const filtered = entries.filter(
    (entry) =>
      (state.kind === 'all' || entry.kind === state.kind) &&
      (state.size === 'all' || (state.size === 'known') === (entry.measuredBytes !== undefined)) &&
      (entry.name + ' ' + (entry.pathHint ?? ''))
        .toLowerCase()
        .includes(state.search.toLowerCase()),
  );
  filtered.sort((left, right) => compareAssets(left, right, state.order));
  const selected = entries.find((entry) => entry.id === state.selectedId);
  return (
    <>
      <ExplorerFilters
        state={state}
        change={filter}
        count={filtered.length}
        loading={loading}
        error={error}
      />
      <InspectionPane
        label="Asset Explorer"
        scope={'explorer:' + workspaceId + ':' + inventory.id}
        selectedId={state.selectedId}
        listReady={!loading}
        close={() => change({ selectedId: '' })}
        list={
          <ExplorerList
            entries={filtered}
            inventory={inventory}
            workspaceId={workspaceId}
            state={state}
            change={change}
            loading={loading}
          />
        }
        detail={(controls) =>
          selected ? (
            <ExplorerDetail
              key={selected.id + inventory.generation}
              entry={selected}
              inventory={inventory}
              workspaceId={workspaceId}
              controls={controls}
            />
          ) : (
            <DetailUnavailable
              label="Asset details"
              message="This asset is unavailable in the current inventory generation."
              controls={controls}
            />
          )
        }
      />
    </>
  );
}
export function duplicateCount(entry: ExplorerEntry): number {
  return Math.max(0, ...entry.variants.map((variant) => variant.measurement?.duplicateFiles ?? 0));
}
function compareAssets(left: ExplorerEntry, right: ExplorerEntry, order: string): number {
  if (order === 'size')
    return (
      (right.measuredBytes ?? -1) - (left.measuredBytes ?? -1) ||
      left.name.localeCompare(right.name)
    );
  if (order === 'duplicates')
    return duplicateCount(right) - duplicateCount(left) || left.name.localeCompare(right.name);
  return left.name.localeCompare(right.name);
}
