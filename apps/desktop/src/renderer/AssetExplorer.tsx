import type { Project } from '@bkb/protocol';
import { useBundleAssets } from './use-bundle-assets';
import { ExplorerBrowser } from './ExplorerBrowser';
import { Button } from './ui/Button';
import { EmptyState } from './ui/EmptyState';
import { Icon } from './ui/Icon';

// The assets of the development bundle Metro serves for the project, read from its asset graph.
export function AssetExplorer({
  project,
  endpoint,
  platform,
}: {
  project: Project;
  endpoint: string;
  platform: 'android' | 'ios';
}): React.JSX.Element {
  const assets = useBundleAssets({
    workspaceId: project.workspaceId,
    endpoint,
    entry: '',
    platform,
  });
  const inventory = assets.inventory;
  const error = assets.error || inventory?.error || inventory?.measurement?.reason;
  const refresh = <RefreshAssetsButton busy={assets.busy} refresh={assets.refresh} />;
  return (
    <section className="ui-tool-view" aria-label="Assets">
      {inventory?.status === 'ready' ? (
        <ExplorerBrowser
          key={inventory.id}
          workspaceId={project.workspaceId}
          inventory={inventory}
          refresh={refresh}
        />
      ) : error ? (
        <EmptyState icon="image" title="Assets unavailable" actions={refresh}>
          {error}
        </EmptyState>
      ) : (
        <EmptyState icon="image" title="Loading assets">
          Reading the bundle’s assets from Metro.
        </EmptyState>
      )}
    </section>
  );
}

export function RefreshAssetsButton({
  busy,
  refresh,
}: {
  busy: boolean;
  refresh: () => void;
}): React.JSX.Element {
  return (
    <Button
      className="ui-toolbar__button ui-toolbar__button--icon"
      aria-label="Refresh assets"
      title="Refresh assets"
      disabled={busy}
      aria-busy={busy}
      onClick={refresh}
    >
      <Icon name="refresh" size={20} />
    </Button>
  );
}
