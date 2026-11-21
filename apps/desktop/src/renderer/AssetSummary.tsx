import type { AssetRow, AssetSnapshot } from '@bkb/protocol/assets-workbench';
import { PanelSection, ActionGroup } from './ui/Layout';
import { Button } from './ui/Button';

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
  close,
}: {
  row: AssetRow;
  openSource: () => void;
  close: () => void;
}): React.JSX.Element {
  return (
    <PanelSection aria-label="Selected asset entry">
      <h2>{row.name}</h2>
      <dl>
        <dt>Category</dt>
        <dd>{row.category}</dd>
        <dt>Bytes</dt>
        <dd>{bytesLabel(row.bytes)}</dd>
        <dt>Package</dt>
        <dd>{row.packageName || 'Not applicable'}</dd>
        <dt>Content SHA-256</dt>
        <dd className="code">{row.sha256 ?? 'Unavailable'}</dd>
        <dt>File extension</dt>
        <dd>{row.extension ?? 'Unavailable'}</dd>
        <dt>Logical asset</dt>
        <dd>{row.logicalName ?? 'Not applicable'}</dd>
        <dt>Scale / platform</dt>
        <dd>
          {row.scale ?? 'Unavailable'} / {row.platform ?? 'Unavailable'}
        </dd>
        <dt>Duplicate content group</dt>
        <dd className="code">{row.duplicateGroup ?? 'None observed'}</dd>
      </dl>
      <ActionGroup>
        <Button disabled={!row.source || row.change === 'removed'} onClick={openSource}>
          Open module source
        </Button>
        <Button onClick={close}>Close entry details</Button>
      </ActionGroup>
    </PanelSection>
  );
}
