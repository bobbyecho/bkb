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
import { DetailPanel } from './ui/DetailPanel';
import type { DetailFact } from './ui/DetailFacts';
import type { DetailControls } from './ui/InspectionPane';
import { bytesLabel } from './AssetSummary';
import { StatusBadge } from './ui/StatusBadge';
import { operationError } from './use-agent';

export function ExplorerDetail({
  entry,
  inventory,
  workspaceId,
  controls,
}: {
  entry: ExplorerEntry;
  inventory: ExplorerSummary;
  workspaceId: string;
  controls: DetailControls;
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
    <DetailPanel
      label="Asset details"
      lead={entry.name}
      badge={<StatusBadge>{entry.kind}</StatusBadge>}
      actions={
        <Button
          size="compact"
          disabled={measurement?.status !== 'available'}
          title="Opens this asset file, not a guessed component usage line."
          onClick={() => {
            void open();
          }}
        >
          Open asset file
        </Button>
      }
      facts={variantFacts(entry, inventory, variant)}
      controls={controls}
      tone="plain"
    >
      <PanelSection>
        {measurement?.status === 'available' ? (
          <AssetPreview request={request} name={entry.name} kind={entry.kind} />
        ) : (
          <p role="status">
            Preview is unavailable while this file is being checked, or its format/path is
            unsupported.
          </p>
        )}
        <VariantField
          entry={entry}
          variant={variant}
          choose={(next) => {
            setVariant(next);
            setMessage('');
          }}
        />
        {measurement?.reason && <p role="status">{measurement.reason}</p>}
        <p className="muted">
          Source-file bytes are separate from Bundle Analysis and shipped artifact bytes.
        </p>
        {message && <p role="status">{message}</p>}
      </PanelSection>
    </DetailPanel>
  );
}
function VariantField({
  entry,
  variant,
  choose,
}: {
  entry: ExplorerEntry;
  variant: number;
  choose: (variant: number) => void;
}): React.JSX.Element {
  return (
    <Field>
      Asset variant
      <SelectField
        aria-label="Asset variant"
        value={variant}
        onChange={(event) => choose(Number(event.target.value))}
      >
        {entry.variants.map((item, index) => (
          <option key={index} value={index}>
            {item.scale}x / {item.pathHint?.split(/[\\/]/).at(-1) ?? 'Registered metadata'}
          </option>
        ))}
      </SelectField>
    </Field>
  );
}

function variantFacts(
  entry: ExplorerEntry,
  inventory: ExplorerSummary,
  variant: number,
): DetailFact[] {
  const selected = entry.variants[variant];
  const measurement = selected?.measurement;
  const dimensions =
    measurement?.width && measurement.height
      ? `${measurement.width} × ${measurement.height} / file header`
      : entry.width !== undefined && entry.height !== undefined
        ? `${entry.width} × ${entry.height} / reported, not measured`
        : 'Unavailable';
  return [
    { label: 'Source', value: inventory.source },
    { label: 'Coverage', value: inventory.coverage },
    selected?.pathHint
      ? { label: 'Path', value: '', pathStart: selected.pathHint }
      : { label: 'Path', value: 'No authorized host path' },
    {
      label: 'Size',
      value:
        measurement?.bytes === undefined
          ? 'Unavailable'
          : bytesLabel(measurement.bytes) + ' / development file bytes',
      mono: true,
    },
    { label: 'Dimensions', value: dimensions, mono: true },
    { label: 'Format', value: measurement?.font?.format ?? entry.extension },
    ...(measurement?.font
      ? [
          { label: 'Font family', value: measurement.font.family ?? 'Unavailable' },
          { label: 'Font style', value: measurement.font.subfamily ?? 'Unavailable' },
        ]
      : []),
    { label: 'SHA-256', value: measurement?.sha256 ?? 'Unavailable', mono: true },
    {
      label: 'Duplicates',
      value: measurement?.duplicateFiles
        ? `${measurement.duplicateFiles} distinct measured files share this content.`
        : 'Not established beyond the measured subset.',
    },
    {
      label: 'Visibility',
      value: 'Unknown. Registration or graph membership does not prove display or use.',
    },
  ];
}
