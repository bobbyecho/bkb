import type { ExplorerEntry, ExplorerSummary } from '@bkb/protocol/asset-explorer';
import type { ExplorerPresentation } from './use-asset-explorer';
import { AssetPreview } from './AssetPreview';
import { PanelSection, ActionGroup } from './ui/Layout';
import { SelectableRow } from './ui/SelectableRow';
import { Button } from './ui/Button';
import { bytesLabel } from './AssetSummary';

const PAGE = 50;

export function ExplorerList({
  entries,
  inventory,
  workspaceId,
  state,
  change,
}: {
  entries: ExplorerEntry[];
  inventory: ExplorerSummary;
  workspaceId: string;
  state: ExplorerPresentation;
  change: (next: Partial<ExplorerPresentation>) => void;
}): React.JSX.Element {
  return (
    <PanelSection>
      <div className="ui-asset-grid" role="group" aria-label="Asset inventory">
        {entries.slice(state.offset, state.offset + PAGE).map((entry) => (
          <ExplorerTile
            key={entry.id}
            entry={entry}
            inventory={inventory}
            workspaceId={workspaceId}
            selected={entry.id === state.selectedId}
            select={() => change({ selectedId: entry.id })}
          />
        ))}
      </div>
      {entries.length > PAGE && (
        <ActionGroup>
          <Button
            disabled={!state.offset}
            onClick={() => change({ offset: Math.max(0, state.offset - PAGE) })}
          >
            Previous assets
          </Button>
          <Button
            disabled={state.offset + PAGE >= entries.length}
            onClick={() => change({ offset: state.offset + PAGE })}
          >
            Next assets
          </Button>
        </ActionGroup>
      )}
    </PanelSection>
  );
}
function ExplorerTile({
  entry,
  inventory,
  workspaceId,
  selected,
  select,
}: {
  entry: ExplorerEntry;
  inventory: ExplorerSummary;
  workspaceId: string;
  selected: boolean;
  select: () => void;
}): React.JSX.Element {
  return (
    <SelectableRow
      className="ui-asset-tile"
      data-inspection-key={entry.id}
      selected={selected}
      onClick={select}
    >
      {entry.variants[0]?.measurement?.status === 'available' ? (
        <AssetPreview
          compact
          request={{
            workspaceId,
            inventoryId: inventory.id,
            generation: inventory.generation,
            entryId: entry.id,
            variant: 0,
          }}
          name={entry.name}
          kind={entry.kind}
        />
      ) : (
        <div className="ui-asset-preview ui-asset-preview--compact">
          <span className="ui-asset-placeholder">{entry.kind === 'font' ? 'Aa' : entry.kind}</span>
        </div>
      )}
      <span className="ui-asset-name">{entry.name}</span>
      {entry.measuredBytes !== undefined && (
        <span className="muted">{bytesLabel(entry.measuredBytes)}</span>
      )}
    </SelectableRow>
  );
}
