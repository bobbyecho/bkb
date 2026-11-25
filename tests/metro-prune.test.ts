import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { pruneIdleMetros } from '../packages/agent/src/metro-registration';
import { SessionStore } from '../packages/agent/src/store';
import type { Project } from '../packages/protocol/src/models';

function project(metroEndpoints: string[]): Project {
  return {
    id: 'p',
    workspaceId: 'w',
    name: 'orders',
    root: '/app',
    framework: 'react-native',
    reactNativeVersion: '0.70.0',
    token: 't',
    metroEndpoints,
  };
}

describe('idle Metro cleanup', () => {
  it('forgets registered endpoints nothing listens on', async () => {
    const store = new SessionStore();
    const entry = project(['http://127.0.0.1:8081', 'http://127.0.0.1:18088']);
    store.projects.set('w', entry);
    const directory = await mkdtemp(join(tmpdir(), 'bkb-prune-'));
    await pruneIdleMetros(directory, store, (endpoint) =>
      Promise.resolve(endpoint.endsWith(':8081')),
    );
    expect(entry.metroEndpoints).toEqual(['http://127.0.0.1:8081']);
  });

  it('keeps an endpoint whose Metro listens only on ::1', async () => {
    const store = new SessionStore();
    const entry = project(['http://127.0.0.1:8084']);
    store.projects.set('w', entry);
    const directory = await mkdtemp(join(tmpdir(), 'bkb-prune-'));
    await pruneIdleMetros(directory, store, (endpoint) =>
      Promise.resolve(endpoint === 'http://[::1]:8084'),
    );
    expect(entry.metroEndpoints).toEqual(['http://127.0.0.1:8084']);
  });
});
