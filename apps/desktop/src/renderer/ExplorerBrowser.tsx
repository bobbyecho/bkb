import type { ReactNode } from 'react';
import type { ExplorerSummary } from '@bkb/protocol/asset-explorer';
import { useExplorerEntries } from './use-asset-explorer';
import { fileTypes, visibleAssets } from './asset-list';
import type { ExplorerPresentation } from './use-asset-explorer';
import { createViewState } from './use-view-state';
import { ExplorerDetail } from './ExplorerDetail';
import { ExplorerList } from './ExplorerList';
import { EmptyState } from './ui/EmptyState';
import { Toolbar } from './ui/Toolbar';
import { SelectField } from './ui/Fields';
import { InspectionPane } from './ui/InspectionPane';
import { DetailUnavailable } from './ui/DetailPanel';

const useExplorerPresentation = createViewState<ExplorerPresentation>(() => ({
  search: '',
  order: 'largest',
  type: 'all',
  offset: 0,
  selectedId: '',
}));
export function ExplorerBrowser({
  workspaceId,
  inventory,
  refresh,
}: {
  workspaceId: string;
  inventory: ExplorerSummary;
  refresh: ReactNode;
}): React.JSX.Element {
  const { entries, loading, error } = useExplorerEntries(workspaceId, inventory);
  const [state, setState] = useExplorerPresentation(workspaceId + ':' + inventory.id);
  const change = (next: Partial<ExplorerPresentation>): void =>
    setState((previous) => ({ ...previous, ...next }));
  const filtered = visibleAssets(entries, state);
  const selected = entries.find((entry) => entry.id === state.selectedId);
  return (
    <>
      <AssetToolbar
        state={state}
        types={fileTypes(entries)}
        filter={(next) => change({ ...next, offset: 0 })}
        refresh={refresh}
      />
      {error ? (
        <EmptyState icon="image" title="Assets unavailable">
          {error}
        </EmptyState>
      ) : !loading && !filtered.length ? (
        <EmptyState
          icon={entries.length ? 'search' : 'image'}
          title={entries.length ? 'No matching assets' : 'No assets'}
        >
          {entries.length
            ? 'Nothing in this bundle matches the search or the file type.'
            : 'The bundle Metro serves references no assets.'}
        </EmptyState>
      ) : (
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
      )}
    </>
  );
}
function AssetToolbar({
  state,
  types,
  filter,
  refresh,
}: {
  state: ExplorerPresentation;
  types: string[];
  filter: (next: Partial<ExplorerPresentation>) => void;
  refresh: ReactNode;
}): React.JSX.Element {
  return (
    <Toolbar
      search={{
        value: state.search,
        onChange: (search) => filter({ search }),
        label: 'Search assets',
        maxLength: 256,
      }}
      selectCount={2}
      selects={
        <>
          <SelectField
            aria-label="File type"
            value={state.type}
            onChange={(event) => filter({ type: event.target.value })}
          >
            <option value="all">All file types</option>
            {types.map((type) => (
              <option key={type} value={type}>
                {type.toUpperCase()}
              </option>
            ))}
          </SelectField>
          <SelectField
            aria-label="Order"
            value={state.order}
            onChange={(event) => filter({ order: event.target.value })}
          >
            <option value="largest">Largest first</option>
            <option value="smallest">Smallest first</option>
          </SelectField>
        </>
      }
      actions={refresh}
    />
  );
}
