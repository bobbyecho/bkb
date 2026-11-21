import { useState } from 'react';
import type {
  ExplorerEntry,
  ExplorerSummary,
  ExplorerFileRequest,
} from '@bkb/protocol/asset-explorer';
import { AssetPreview } from './AssetPreview';
import { Field, SelectField } from './ui/Fields';
import { PanelSection } from './ui/Layout';
import { Button } from './ui/Button';
import { bytesLabel } from './AssetSummary';
import { operationError } from './use-agent';

export function ExplorerDetail({
  entry,
  inventory,
  workspaceId,
}: {
  entry: ExplorerEntry;
  inventory: ExplorerSummary;
  workspaceId: string;
}): React.JSX.Element {
  const [variant, setVariant] = useState(0);
  const [message, setMessage] = useState('');
  const selected = entry.variants[variant];
  const measurement = selected?.measurement;
  const request: ExplorerFileRequest = {
    workspaceId,
    inventoryId: inventory.id,
    generation: inventory.generation,
    entryId: entry.id,
    variant,
  };
  const open = async (): Promise<void> => {
    try {
      await window.bkb.assetExplorer.openSource(request);
      setMessage('Asset file opened in the configured editor.');
    } catch (error) {
      setMessage(operationError(error));
    }
  };
  return (
    <PanelSection>
      <h2>{entry.name}</h2>
      {measurement?.status === 'available' ? (
        <AssetPreview request={request} name={entry.name} kind={entry.kind} />
      ) : (
        <p role="status">
          Preview is unavailable while this file is being checked, or its format/path is
          unsupported.
        </p>
      )}
      <Field>
        Asset variant
        <SelectField
          aria-label="Asset variant"
          value={variant}
          onChange={(event) => {
            setVariant(Number(event.target.value));
            setMessage('');
          }}
        >
          {entry.variants.map((item, index) => (
            <option key={index} value={index}>
              {item.scale}x / {item.pathHint?.split(/[\\/]/).at(-1) ?? 'Registered metadata'}
            </option>
          ))}
        </SelectField>
      </Field>
      <VariantFacts entry={entry} inventory={inventory} variant={variant} />
      {measurement?.reason && <p role="status">{measurement.reason}</p>}
      <Button
        disabled={measurement?.status !== 'available'}
        onClick={() => {
          void open();
        }}
      >
        Open asset file
      </Button>
      <p className="muted">
        Opens this asset file, not a guessed component usage line. Source-file bytes are separate
        from Bundle Analysis and shipped artifact bytes.
      </p>
      {message && <p role="status">{message}</p>}
    </PanelSection>
  );
}
function VariantFacts({
  entry,
  inventory,
  variant,
}: {
  entry: ExplorerEntry;
  inventory: ExplorerSummary;
  variant: number;
}): React.JSX.Element {
  const selected = entry.variants[variant];
  const measurement = selected?.measurement;
  return (
    <dl>
      <dt>Source</dt>
      <dd>{inventory.source}</dd>
      <dt>Coverage</dt>
      <dd>{inventory.coverage}</dd>
      <dt>Path</dt>
      <dd className="code path">{selected?.pathHint ?? 'No authorized host path'}</dd>
      <dt>Size</dt>
      <dd className="code">
        {measurement?.bytes === undefined
          ? 'Unavailable'
          : bytesLabel(measurement.bytes) + ' / development file bytes'}
      </dd>
      <dt>Dimensions</dt>
      <dd>
        {measurement?.width && measurement.height
          ? `${measurement.width} × ${measurement.height} / file header`
          : entry.width !== undefined && entry.height !== undefined
            ? `${entry.width} × ${entry.height} / reported, not measured`
            : 'Unavailable'}
      </dd>
      <dt>Format</dt>
      <dd>{measurement?.font?.format ?? entry.extension}</dd>
      {measurement?.font && (
        <>
          <dt>Font family</dt>
          <dd>{measurement.font.family ?? 'Unavailable'}</dd>
          <dt>Font style</dt>
          <dd>{measurement.font.subfamily ?? 'Unavailable'}</dd>
        </>
      )}
      <dt>SHA-256</dt>
      <dd className="code path">{measurement?.sha256 ?? 'Unavailable'}</dd>
      <dt>Duplicate content</dt>
      <dd>
        {measurement?.duplicateFiles
          ? `${measurement.duplicateFiles} distinct measured files share this content.`
          : 'Not established beyond the measured subset.'}
      </dd>
      <dt>Runtime visibility</dt>
      <dd>Unknown. Registration or graph membership does not prove display or use.</dd>
    </dl>
  );
}
