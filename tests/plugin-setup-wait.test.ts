import { expect, it } from 'vitest';
import { setupWaitText } from '../apps/desktop/src/renderer/plugin-state';
import type { MetroProcessState } from '../packages/protocol/src/models';

const metro = (status: MetroProcessState['status'], message?: string): MetroProcessState => ({
  workspaceId: 'w',
  port: 8081,
  status,
  ...(message ? { message } : {}),
});

it('puts Metro first, then whether an app is connected', () => {
  expect(setupWaitText('setup', metro('starting'))).toBe('Metro is restarting…');
  expect(setupWaitText('setup', metro('running'))).toBe('Metro is ready. Reload the app.');
  expect(setupWaitText('setup', metro('error', 'Metro exited with code 1.'))).toBe(
    'Metro exited with code 1.',
  );
  expect(setupWaitText('setup', metro('external'))).toBe('Waiting for the app…');
  expect(setupWaitText('unknown', undefined)).toBe('No app connected');
  expect(setupWaitText('setup', undefined)).toBe('Waiting for the app…');
});
