import { describe, expect, it } from 'vitest';
import { projectStatus, projectsView } from '../apps/desktop/src/renderer/projects-rows';
import type { AgentSnapshot, MetroServer, Project } from '../packages/protocol/src/models';

const project = (id: string): Project =>
  ({ id, workspaceId: id, name: id, root: `/work/${id}` }) as Project;
const server = (port: number, extra: Partial<MetroServer>): MetroServer => ({
  port,
  endpoint: `http://127.0.0.1:${port}`,
  origin: 'bkb',
  status: 'running',
  ...extra,
});
const snapshot = (parts: Partial<AgentSnapshot>): AgentSnapshot =>
  ({ projects: [], targets: [], metroServers: [], ...parts }) as unknown as AgentSnapshot;

describe('the projects list', () => {
  it('pairs each project with its running Metro and lists the rest apart', () => {
    const view = projectsView(
      snapshot({
        projects: [project('a'), project('b')],
        metroServers: [
          server(8082, { workspaceId: 'a', status: 'not-running' }),
          server(8081, { workspaceId: 'a' }),
          server(8090, {}),
        ],
      }),
    );
    expect(view.rows[0]?.server?.port).toBe(8081);
    expect(view.rows[1]?.server).toBeUndefined();
    expect(view.others.map((entry) => entry.port)).toEqual([8082, 8090]);
  });

  it('puts a file that cannot be read or decided on ahead of the connection', () => {
    const base = { project: project('a'), server: undefined, connected: true };
    const file = (extra: object) => ({ workspaceId: 'a', status: 'current', ...extra }) as never;
    expect(projectStatus({ ...base, file: file({ status: 'invalid' }) }).label).toBe(
      'Config invalid',
    );
    expect(projectStatus({ ...base, file: file({ approval: 'pending' }) }).label).toBe(
      'Needs approval',
    );
    expect(projectStatus({ ...base, file: file({}) }).label).toBe('Connected');
    expect(projectStatus({ ...base, connected: false, file: undefined }).label).toBe(
      'Not connected',
    );
  });
});
