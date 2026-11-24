import { describe, expect, it } from 'vitest';
import { connectSteps } from '../apps/desktop/src/renderer/connect-steps';

const base = {
  metro: 'ready',
  building: false,
  showBuild: false,
  awaitingApp: false,
  deviceName: 'Pixel',
} as const;
const states = (input: Parameters<typeof connectSteps>[0]): string[] =>
  connectSteps(input).map((step) => step.state);

describe('connect progress', () => {
  it('starts with Metro', () => {
    expect(states({ ...base, metro: 'starting' })).toEqual(['active', 'pending', 'pending']);
  });
  it('opens the app once Metro is ready', () => {
    expect(states(base)).toEqual(['done', 'active', 'pending']);
  });
  it('shows the build only when one ran, and waits for it', () => {
    expect(states({ ...base, showBuild: true, building: true })).toEqual([
      'done',
      'active',
      'pending',
      'pending',
    ]);
  });
  it('finishes by connecting the app to BKB', () => {
    expect(states({ ...base, awaitingApp: true })).toEqual(['done', 'done', 'active']);
  });
});
