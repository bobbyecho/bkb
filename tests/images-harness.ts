import type { SessionStore } from '../packages/agent/src/store';
import { createImageDiagnostics } from '../packages/sdk/src/images/client';
import type { Project } from '../packages/protocol/src/models';
import type { ImageProvider } from '../packages/protocol/src/image-provider';

export const rnImageProvider: ImageProvider = {
  providerId: 'react-native-image',
  providerInstanceId: 'provider-1',
  providerVersion: '0.70.15',
  coverage: ['lifecycle', 'dimensions'],
};
export function imageProject(workspaceId = 'workspace'): Project {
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
export function imageClient(store: SessionStore, project: Project) {
  return createImageDiagnostics(
    [
      { providerId: 'react-native-image', version: '0.70.15' },
      { providerId: 'expo-image', version: '58.0.18' },
    ],
    {
      enabled: true,
      config: {
        projectId: project.id,
        token: project.token,
        connection: { endpoint: store.endpoint },
        app: { id: 'image-app', name: 'Image app' },
      },
    },
  );
}
export function imageTarget(workspaceId = 'workspace', runtime = 'runtime') {
  return {
    id: workspaceId + ':' + runtime,
    projectId: 'same-project',
    workspaceId,
    runtimeInstanceId: runtime,
    appId: 'image-app',
    name: 'Image app',
    source: 'sdk' as const,
    status: 'connected' as const,
  };
}
