import type { AssetRow, AssetSnapshot } from '@bkb/protocol/assets-workbench';
import { PanelSection } from './ui/Layout';
import { DetailPanel } from './ui/DetailPanel';
import type { DetailControls } from './ui/InspectionPane';
import { JumpToCode } from './ui/JumpToCode';
import { StatusBadge } from './ui/StatusBadge';

export function bytesLabel(bytes: number | undefined): string {
  return bytes === undefined ? 'Unavailable' : `${bytes.toLocaleString('en-US')} B`;
}
const assetCoverageLabels = {
  'cli-output': 'CLI output',
  'declared-list': 'Declared manifest list',
  'not-provided': 'Not provided',
};
function inventoryLabel(snapshot: AssetSnapshot): string {
  if (snapshot.assetCoverage === 'not-provided') return 'Unavailable (no inventory provided)';
  return `${bytesLabel(snapshot.summary.shippedAssetBytes)} / ${snapshot.assetCount} files`;
}
export function AssetSummary({ snapshot }: { snapshot: AssetSnapshot }): React.JSX.Element {
  return (
    <PanelSection>
      <h2>Snapshot details</h2>
      <dl>
        <dt>Build</dt>
        <dd>
          {snapshot.build.label} / {snapshot.build.platform} / {snapshot.build.mode} /{' '}
          {snapshot.build.format}
        </dd>
        <dt>Bundle file</dt>
        <dd>{bytesLabel(snapshot.summary.bundleBytes)}</dd>
        <dt>Bundle gzip / Brotli</dt>
        <dd>
          {bytesLabel(snapshot.gzipBytes)} / {bytesLabel(snapshot.brotliBytes)} (whole bundle)
        </dd>
        <dt>Source map</dt>
        <dd>{bytesLabel(snapshot.summary.sourceMapBytes)} (separate file)</dd>
        <dt>Asset inventory coverage</dt>
        <dd>{assetCoverageLabels[snapshot.assetCoverage]}</dd>
        <dt>Included assets</dt>
        <dd>{inventoryLabel(snapshot)}</dd>
        <dt>Unattributed bundle bytes</dt>
        <dd>{bytesLabel(snapshot.summary.unattributedBytes)}</dd>
        <dt>Module attribution</dt>
        <dd>
          {snapshot.summary.attribution === 'unavailable'
            ? 'Unavailable'
            : 'Approximate generated source-map ranges'}
        </dd>
        <dt>Files sharing content hashes</dt>
        <dd>
          {snapshot.assetCoverage === 'not-provided' ? 'Unavailable' : snapshot.duplicateFileCount}
        </dd>
        <dt>Manifest SHA-256</dt>
        <dd>
          <code>{snapshot.manifestSha256}</code>
        </dd>
        <dt>Bundle SHA-256</dt>
        <dd>
          <code>{snapshot.bundleSha256}</code>
        </dd>
      </dl>
      {snapshot.notices.map((notice) => (
        <p className="muted" key={notice}>
          {notice}
        </p>
      ))}
    </PanelSection>
  );
}
export function AssetDetail({
  row,
  openSource,
  controls,
}: {
  row: AssetRow;
  openSource: () => void;
  controls: DetailControls;
}): React.JSX.Element {
  return (
    <DetailPanel
      label="Selected asset entry"
      lead={row.name}
      badge={<StatusBadge>{row.category}</StatusBadge>}
      actions={
        <JumpToCode
          disabledReason={
            !row.source || row.change === 'removed'
              ? 'No module source for this entry in this snapshot.'
              : undefined
          }
          onClick={openSource}
        />
      }
      facts={[
        { label: 'Size', value: bytesLabel(row.bytes), mono: true },
        { label: 'Package', value: row.packageName || 'Not applicable' },
        { label: 'SHA-256', value: row.sha256 ?? 'Unavailable', mono: true },
        { label: 'Extension', value: row.extension ?? 'Unavailable', mono: true },
        { label: 'Logical asset', value: row.logicalName ?? 'Not applicable' },
        {
          label: 'Scale',
          value: `${row.scale ?? 'Unavailable'} / ${row.platform ?? 'Unavailable'}`,
          mono: true,
        },
        { label: 'Duplicates', value: row.duplicateGroup ?? 'None observed', mono: true },
      ]}
      controls={controls}
      tone="plain"
    />
  );
}
