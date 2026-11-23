import { expect, it } from 'vitest';
import { bindingCandidate } from '../apps/desktop/src/renderer/binding-candidate';
import type { AgentSnapshot } from '../packages/protocol/src/models';

const workspaceId = 'workspace';
const targetId = 'target';
const device = (patch: Record<string, unknown> = {}) => ({
  id: 'android:emulator-5554',
  name: 'Pixel',
  platform: 'android',
  kind: 'emulator',
  status: 'connected',
  ...patch,
});
const target = (patch: Record<string, unknown> = {}) => ({
  id: targetId,
  workspaceId,
  source: 'sdk',
  status: 'connected',
  capabilities: { nativeBinding: { status: 'available', reason: 'ready' } },
  ...patch,
});
const snapshot = (devices: unknown[], targets: unknown[]): AgentSnapshot =>
  ({ devices, targets }) as unknown as AgentSnapshot;

it('offers a verification for a connected SDK app on a connected device', () => {
  const state = snapshot([device()], [target()]);
  expect(bindingCandidate(state, workspaceId, targetId, 'android:emulator-5554')).toEqual({
    operation: 'verify',
    workspaceId,
    targetId,
    deviceId: 'android:emulator-5554',
  });
});

it('offers nothing when the app or device cannot take part', () => {
  const id = 'android:emulator-5554';
  const state = snapshot([device()], [target()]);
  expect(bindingCandidate(state, workspaceId, 'all', id)).toBeUndefined();
  expect(bindingCandidate(state, workspaceId, targetId, 'all')).toBeUndefined();
  const offline = snapshot([device({ status: 'disconnected' })], [target()]);
  expect(bindingCandidate(offline, workspaceId, targetId, id)).toBeUndefined();
  const phone = snapshot(
    [device({ id: 'ios:phone', platform: 'ios', kind: 'physical' })],
    [target()],
  );
  expect(bindingCandidate(phone, workspaceId, targetId, 'ios:phone')).toBeUndefined();
  const metroOnly = snapshot([device()], [target({ source: 'metro' })]);
  expect(bindingCandidate(metroOnly, workspaceId, targetId, id)).toBeUndefined();
  const unsupported = snapshot(
    [device()],
    [target({ capabilities: { nativeBinding: { status: 'unavailable', reason: 'old SDK' } } })],
  );
  expect(bindingCandidate(unsupported, workspaceId, targetId, id)).toBeUndefined();
});

it('does not start a second verification for a verified app', () => {
  const verified = snapshot([device()], [target({ binding: { id: 'proof' } })]);
  expect(
    bindingCandidate(verified, workspaceId, targetId, 'android:emulator-5554'),
  ).toBeUndefined();
});
