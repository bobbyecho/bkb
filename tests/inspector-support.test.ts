import { afterEach, describe, expect, it, vi } from 'vitest';
import { inspectorSupport } from '../packages/protocol/src';
import type { InspectorProvider, RuntimeMetadata } from '../packages/protocol/src';
import { SessionStore } from '../packages/agent/src/store';
import { startSdkServer } from '../packages/agent/src/sdk-server';
import { runtimeEngine } from '../packages/sdk/src/runtime-engine';
import { createLogger } from '../packages/sdk/src';
import { fixtureProject } from './project-harness';

const cleanup: Array<() => Promise<void> | void> = [];
afterEach(async () => {
  for (const close of cleanup.splice(0).reverse()) await close();
  vi.unstubAllGlobals();
});

function unsupportedReason(metadata: RuntimeMetadata | undefined): string {
  const support = inspectorSupport(metadata);
  if (support.supported) throw new Error('Expected the runtime to be unsupported.');
  return support.reason;
}

describe('inspectorSupport', () => {
  it('supports Hermes only', () => {
    expect(inspectorSupport({ engine: 'hermes' })).toEqual({ supported: true });
    expect(unsupportedReason({ engine: 'jsc' })).toContain('Hermes');
    expect(unsupportedReason({ engine: 'unknown' })).toContain('Hermes');
  });

  it('asks for an SDK update when the app does not report its engine', () => {
    const unreported: Array<RuntimeMetadata | undefined> = [undefined, {}, { platform: 'android' }];
    for (const metadata of unreported)
      expect(unsupportedReason(metadata)).toContain('Update @bkbdev/core');
  });
});

describe('runtimeEngine', () => {
  it('reports Hermes when the runtime defines HermesInternal, otherwise unknown', () => {
    expect(runtimeEngine()).toBe('unknown');
    vi.stubGlobal('HermesInternal', {});
    expect(runtimeEngine()).toBe('hermes');
  });
});

async function connect(runtimeMetadata: RuntimeMetadata | undefined) {
  const store = new SessionStore();
  const project = fixtureProject();
  store.projects.set(project.workspaceId, project);
  cleanup.push(await startSdkServer(store));
  let measurements = 0;
  const provider: InspectorProvider = {
    enabled: true,
    instanceId: 'inspector',
    measure: () => {
      measurements++;
      return Promise.reject(new Error('not requested'));
    },
    inspect: () => Promise.reject(new Error('not requested')),
    dispose: () => undefined,
  };
  const logger = createLogger({
    enabled: true,
    config: {
      projectId: project.id,
      token: project.token,
      connection: { endpoint: store.endpoint },
      app: { id: 'com.example.inspector' },
    },
    inspector: provider,
    ...(runtimeMetadata ? { runtimeMetadata } : {}),
  });
  cleanup.push(() => {
    logger.disconnect();
    store.inspector.close();
  });
  await expect.poll(() => [...store.targets.values()][0]?.status).toBe('connected');
  const target = [...store.targets.values()][0];
  if (!target) throw new Error('No target');
  return { store, target, project, measurements: () => measurements };
}

describe('the agent', () => {
  it('registers no inspector for a runtime that is not Hermes or does not say', async () => {
    for (const metadata of [undefined, { engine: 'jsc' as const }]) {
      const { store, target, project, measurements } = await connect(metadata);
      expect(target.inspectorInstanceId).toBeUndefined();
      expect(target.capabilities?.inspector?.status).toBe('unavailable');
      const scope = {
        workspaceId: project.workspaceId,
        targetId: target.id,
        runtimeInstanceId: target.runtimeInstanceId,
        deviceId: 'android:device',
        bindingId: 'binding',
      };
      await expect(
        store.inspector.request({
          scope,
          instanceId: 'inspector',
          command: { operation: 'measure' },
        }),
      ).rejects.toThrow('changed');
      expect(measurements()).toBe(0);
      for (const close of cleanup.splice(0).reverse()) await close();
    }
  });

  it('registers the inspector for a Hermes runtime', async () => {
    const { target } = await connect({ engine: 'hermes' });
    expect(target.inspectorInstanceId).toBe('inspector');
  });
});
