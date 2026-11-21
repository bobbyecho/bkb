import type { ExplorerEntry, ExplorerSummary } from '@bkb/protocol/asset-explorer';
import type { ExplorerPresentation } from './use-asset-explorer';
import { AssetPreview } from './AssetPreview';
import { Field, TextField, SelectField } from './ui/Fields';
import { FieldGrid, PanelSection, ActionGroup } from './ui/Layout';
import { SelectableRow } from './ui/SelectableRow';
import { Button } from './ui/Button';
import { bytesLabel } from './AssetSummary';

export function ExplorerFilters({
  state,
  change,
  count,
  loading,
  error,
}: {
  state: ExplorerPresentation;
  change: (next: Partial<ExplorerPresentation>) => void;
  count: number;
  loading: boolean;
  error: string;
}): React.JSX.Element {
  return (
    <PanelSection>
      <FieldGrid>
        <Field>
          Search assets
          <TextField
            type="search"
            value={state.search}
            onChange={(event) => change({ search: event.target.value })}
          />
        </Field>
        <Field>
          Asset kind
          <SelectField
            aria-label="Asset kind"
            value={state.kind}
            onChange={(event) => change({ kind: event.target.value })}
          >
            {['all', 'image', 'font', 'media', 'other'].map((kind) => (
              <option key={kind} value={kind}>
                {kind === 'all' ? 'All kinds' : kind}
              </option>
            ))}
          </SelectField>
        </Field>
        <Field>
          Asset size
          <SelectField
            aria-label="Asset size"
            value={state.size}
            onChange={(event) => change({ size: event.target.value })}
          >
            <option value="all">All sizes</option>
            <option value="known">Measured sizes</option>
            <option value="unknown">Size unavailable</option>
          </SelectField>
        </Field>
        <Field>
          Asset order
          <SelectField
            aria-label="Asset order"
            value={state.order}
            onChange={(event) => change({ order: event.target.value })}
          >
            <option value="name">Name</option>
            <option value="size">Known file size</option>
            <option value="duplicates">Duplicate content</option>
          </SelectField>
        </Field>
      </FieldGrid>
      <p>
        {count} matching assets. Unknown sizes sort last. Duplicate findings cover only measured
        files.
      </p>
      {loading && <p role="status">Loading inventory…</p>}
      {error && <p role="alert">{error}</p>}
    </PanelSection>
  );
}
export function ExplorerList({
  entries,
  inventory,
  workspaceId,
  state,
  change,
  loading,
}: {
  entries: ExplorerEntry[];
  inventory: ExplorerSummary;
  workspaceId: string;
  state: ExplorerPresentation;
  change: (next: Partial<ExplorerPresentation>) => void;
  loading: boolean;
}): React.JSX.Element {
  return (
    <PanelSection>
      <div className="ui-asset-grid" role="group" aria-label="Asset inventory">
        {!loading && !entries.length && <p>No matching assets.</p>}
        {entries.slice(state.offset, state.offset + 50).map((entry) => (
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
      <ActionGroup>
        <Button
          disabled={!state.offset}
          onClick={() => change({ offset: Math.max(0, state.offset - 50) })}
        >
          Previous assets
        </Button>
        <Button
          disabled={state.offset + 50 >= entries.length}
          onClick={() => change({ offset: state.offset + 50 })}
        >
          Next assets
        </Button>
      </ActionGroup>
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
  const duplicate = entry.variants.some(
    (variant) => (variant.measurement?.duplicateFiles ?? 0) > 1,
  );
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
      <span className="muted">
        {entry.measuredBytes === undefined
          ? 'Size unavailable'
          : bytesLabel(entry.measuredBytes) + ' / development files'}
      </span>
      <span className="muted">
        {entry.variants.length} variant(s){duplicate ? ' / duplicate content' : ''}
      </span>
    </SelectableRow>
  );
}
