import type { ReactNode } from 'react';
import type { Project } from '@bkb/protocol';
import { AssetExplorer } from './AssetExplorer';
import { EmptyState } from './ui/EmptyState';

export function Assets({
  project,
  metroEndpoint,
  platform,
  connect,
}: {
  project: Project | undefined;
  metroEndpoint: string;
  platform: 'android' | 'ios';
  // The header's Connect button, offered again when no Metro is registered for the project.
  connect: ReactNode;
}): React.JSX.Element {
  if (!project)
    return (
      <section className="ui-tool-view" aria-label="Assets">
        <EmptyState icon="image" title="No project selected">
          Select a project to browse its bundle assets.
        </EmptyState>
      </section>
    );
  const endpoint =
    metroEndpoint === 'all' && project.metroEndpoints.length === 1
      ? (project.metroEndpoints[0] ?? '')
      : metroEndpoint;
  if (!endpoint || endpoint === 'all' || !project.metroEndpoints.includes(endpoint))
    return (
      <section className="ui-tool-view" aria-label="Assets">
        <EmptyState icon="image" title="Metro is not running" actions={connect}>
          Assets are read from the project’s Metro. The app can keep running and sending logs
          without it, from the bundle it already loaded. Connect starts Metro again.
        </EmptyState>
      </section>
    );
  return (
    <AssetExplorer
      key={JSON.stringify([project.workspaceId, project.token, endpoint, platform])}
      project={project}
      endpoint={endpoint}
      platform={platform}
    />
  );
}
