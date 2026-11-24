import { expect, it } from 'vitest';
import { pluginState } from '../apps/desktop/src/renderer/plugin-state';
import type { AgentSnapshot } from '../packages/protocol/src/models';

const target = (patch: Record<string, unknown> = {}) => ({
  id: 't',
  workspaceId: 'w',
  source: 'sdk',
  kind: 'runtime',
  status: 'connected',
  capabilities: {},
  ...patch,
});
const snapshot = (...targets: unknown[]): AgentSnapshot =>
  ({ targets }) as unknown as AgentSnapshot;
const reports = (status: string) => ({ capabilities: { reRenders: { status, reason: 'x' } } });

it('is unknown while no app of the project is connected', () => {
  expect(pluginState(snapshot(), 'w', 'reRenders')).toBe('unknown');
  expect(pluginState(snapshot(target({ status: 'disconnected' })), 'w', 'reRenders')).toBe(
    'unknown',
  );
  expect(pluginState(snapshot(target({ workspaceId: 'other' })), 'w', 'reRenders')).toBe('unknown');
  expect(pluginState(snapshot(target({ source: 'metro' })), 'w', 'reRenders')).toBe('unknown');
});

it('is active only when a connected app reports the capability', () => {
  expect(pluginState(snapshot(target(reports('available'))), 'w', 'reRenders')).toBe('active');
  expect(pluginState(snapshot(target(reports('limited'))), 'w', 'reRenders')).toBe('active');
  expect(pluginState(snapshot(target(), target(reports('available'))), 'w', 'reRenders')).toBe(
    'active',
  );
});

it('needs setup when a connected app does not report it', () => {
  expect(pluginState(snapshot(target()), 'w', 'reRenders')).toBe('setup');
  expect(pluginState(snapshot(target(reports('unavailable'))), 'w', 'reRenders')).toBe('setup');
});

it('reads the Zustand plugin from its own capability, independent of Re-renders', () => {
  const zustand = (status: string) => ({
    capabilities: { stateStores: { status, reason: 'x' } },
  });
  expect(pluginState(snapshot(target(zustand('available'))), 'w', 'stateStores')).toBe('active');
  expect(pluginState(snapshot(target(zustand('available'))), 'w', 'reRenders')).toBe('setup');
  expect(pluginState(snapshot(target(zustand('unavailable'))), 'w', 'stateStores')).toBe('setup');
  expect(pluginState(snapshot(), 'w', 'stateStores')).toBe('unknown');
});
