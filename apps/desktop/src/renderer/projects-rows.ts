import type { AgentSnapshot, MetroServer, PairingFileState, Project } from '@bkb/protocol';
import { isRunning } from './metro-rows';

export interface ProjectRow {
  project: Project;
  // The Metro BKB shows for the project: a running one first, else a saved or reserved one.
  server: MetroServer | undefined;
  file: PairingFileState | undefined;
  connected: boolean;
}

export interface ProjectsView {
  rows: ProjectRow[];
  // Metro servers no row shows: another program's, a project BKB does not know, a second one.
  others: MetroServer[];
}

function serverFor(project: Project, servers: MetroServer[]): MetroServer | undefined {
  const own = servers.filter((server) => server.workspaceId === project.workspaceId);
  return own.find(isRunning) ?? own[0];
}

// Projects and Metro servers on one list: one row per project with its Metro, and the Metro
// servers that belong to no project listed apart.
export function projectsView(snapshot: AgentSnapshot): ProjectsView {
  const servers = snapshot.metroServers ?? [];
  const rows = snapshot.projects.map((project) => ({
    project,
    server: serverFor(project, servers),
    file: snapshot.pairingFiles?.find((state) => state.workspaceId === project.workspaceId),
    connected: snapshot.targets.some(
      (target) =>
        target.workspaceId === project.workspaceId &&
        target.kind !== 'bundler' &&
        target.status === 'connected',
    ),
  }));
  const shown = new Set(rows.flatMap((row) => (row.server ? [row.server.port] : [])));
  return { rows, others: servers.filter((server) => !shown.has(server.port)) };
}

// What the project's own file says, as a badge: an unreadable or undecided file first.
export function projectStatus(row: ProjectRow): {
  label: string;
  tone: 'neutral' | 'success' | 'warning' | 'danger';
} {
  if (row.file?.status === 'invalid') return { label: 'Config invalid', tone: 'danger' };
  if (row.file?.approval === 'pending') return { label: 'Needs approval', tone: 'warning' };
  if (row.connected) return { label: 'Connected', tone: 'success' };
  return { label: 'Not connected', tone: 'neutral' };
}
