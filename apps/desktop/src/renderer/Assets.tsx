import type { Project } from '@bkb/protocol';
import { AssetExplorer } from './AssetExplorer';

export function Assets({
  project,
  metroEndpoint,
  platform,
}: {
  project: Project | undefined;
  metroEndpoint: string;
  platform: 'android' | 'ios';
}): React.JSX.Element {
  if (!project)
    return (
      <section className="empty-state">
        <h1>Assets</h1>
        <p>Select a project to browse its bundle assets.</p>
      </section>
    );
  const endpoint =
    metroEndpoint === 'all' && project.metroEndpoints.length === 1
      ? (project.metroEndpoints[0] ?? '')
      : metroEndpoint;
  if (!endpoint || endpoint === 'all' || !project.metroEndpoints.includes(endpoint))
    return (
      <section className="empty-state">
        <h1>Assets</h1>
        <p>
          {project.metroEndpoints.length
            ? 'Select one Metro server in the toolbar to browse its bundle assets.'
            : 'Connect a Metro server in Connections to browse this project’s bundle assets.'}
        </p>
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
