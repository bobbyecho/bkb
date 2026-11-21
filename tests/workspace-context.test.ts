import { expect, it } from 'vitest';
import {
  rememberWorkspaceContext,
  resolveSelectedProject,
} from '../apps/desktop/src/renderer/workspace-context';
import type { WorkspaceContext } from '../apps/desktop/src/renderer/workspace-context';
import type { Project } from '../packages/protocol/src/models';

function project(workspaceId: string): Project {
  return {
    id: 'shared-project',
    workspaceId,
    name: 'same-name',
    root: '/work/' + workspaceId,
    framework: 'react-native',
    reactNativeVersion: '0.70.15',
    token: 'test-token',
    metroEndpoints: [],
  };
}

it('requires an explicit replacement when the selected workspace is removed', () => {
  const left = project('left');
  const right = project('right');
  expect(resolveSelectedProject([left], '')).toBe(left);
  expect(resolveSelectedProject([left, right], '')).toBeUndefined();
  expect(resolveSelectedProject([left, right], 'left')).toBe(left);
  expect(resolveSelectedProject([right], 'left')).toBeUndefined();
  expect(resolveSelectedProject([right], 'right')).toBe(right);
});

it('isolates workspace selectors and evicts old UI contexts without retaining diagnostics', () => {
  const left = { deviceId: 'device-left', targetId: 'runtime-left', metroEndpoint: 'metro-left' };
  const right = { deviceId: 'unbound', targetId: 'all', metroEndpoint: 'all' };
  let contexts: Array<WorkspaceContext & { workspaceId: string }> = [];
  contexts = rememberWorkspaceContext(contexts, 'left', left);
  contexts = rememberWorkspaceContext(contexts, 'right', right);
  expect(contexts.find((entry) => entry.workspaceId === 'left')).toEqual({
    workspaceId: 'left',
    ...left,
  });
  expect(contexts.find((entry) => entry.workspaceId === 'right')).toEqual({
    workspaceId: 'right',
    ...right,
  });
  for (let index = 0; index < 31; index++) {
    contexts = rememberWorkspaceContext(contexts, 'workspace-' + index, right);
  }
  expect(contexts).toHaveLength(32);
  expect(contexts.find((entry) => entry.workspaceId === 'left')).toBeUndefined();
  expect(contexts.find((entry) => entry.workspaceId === 'right')).toEqual({
    workspaceId: 'right',
    ...right,
  });
});
