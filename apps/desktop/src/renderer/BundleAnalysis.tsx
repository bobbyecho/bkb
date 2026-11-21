import { useState } from 'react';
import type { Project } from '@bkb/protocol';
import { useAssets } from './use-assets';
import { Button } from './ui/Button';
import { ActionGroup, PanelHeader, PanelSection, Disclosure } from './ui/Layout';
import { AssetGeneration } from './AssetGeneration';
import { AssetSummary } from './AssetSummary';
import { AssetSnapshots } from './AssetSnapshots';
import { AssetBrowser } from './AssetBrowser';

export function BundleAnalysis({ project }: { project: Project | undefined }): React.JSX.Element {
  return project ? (
    <BundleWorkspace key={project.workspaceId} project={project} />
  ) : (
    <section className="empty-state">
      <h1>Bundle Analysis</h1>
      <p>Select a project to analyze build artifacts.</p>
    </section>
  );
}
function BundleWorkspace({ project }: { project: Project }): React.JSX.Element {
  const assets = useAssets(project.workspaceId);
  const [showGeneration, setShowGeneration] = useState(false);
  const snapshot = assets.state.snapshots.find((entry) => entry.id === assets.snapshotId);
  const busy = assets.isStarting || assets.state.jobs.some((job) => job.status === 'running');
  return (
    <section className="assets-view" aria-label="Bundle Analysis">
      <PanelHeader>
        <div>
          <h1>Bundle Analysis</h1>
          <p>{project.name} / workspace build artifacts</p>
        </div>
        <ActionGroup>
          <Button
            aria-expanded={showGeneration}
            aria-controls="asset-generation"
            onClick={() => setShowGeneration(!showGeneration)}
          >
            Configure bundle generation
          </Button>
          <Button
            variant="primary"
            disabled={busy}
            onClick={() => {
              void assets.import();
            }}
          >
            Import artifact manifest
          </Button>
        </ActionGroup>
      </PanelHeader>
      {assets.error && (
        <PanelSection>
          <p role="alert">{assets.error}</p>
          <Button onClick={assets.dismiss}>Dismiss asset error</Button>
        </PanelSection>
      )}
      <div id="asset-generation" hidden={!showGeneration}>
        <AssetGeneration project={project} busy={busy} generate={assets.generate} />
      </div>
      <AssetSnapshots assets={assets} />
      {snapshot && (
        <>
          <Disclosure label="Snapshot details">
            <AssetSummary snapshot={snapshot} />
          </Disclosure>
          <AssetBrowser
            key={snapshot.id}
            workspaceId={project.workspaceId}
            snapshot={snapshot}
            snapshots={assets.state.snapshots}
            operate={assets.operate}
          />
        </>
      )}
    </section>
  );
}
