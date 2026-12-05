import type { Project } from '../packages/protocol/src/models';

export function fixtureProject(workspaceId = 'workspace'): Project {
  return {
    id: 'same-project',
    workspaceId,
    name: workspaceId,
    root: '/fixtures/' + workspaceId,
    framework: 'react-native',
    reactNativeVersion: '0.70.15',
    token: workspaceId.repeat(24),
    metroEndpoints: [],
  };
}
export function fixtureTarget(workspaceId = 'workspace', runtime = 'runtime') {
  return {
    id: workspaceId + ':' + runtime,
    projectId: 'same-project',
    workspaceId,
    runtimeInstanceId: runtime,
    appId: 'fixture-app',
    name: 'Fixture app',
    source: 'sdk' as const,
    status: 'connected' as const,
  };
}
