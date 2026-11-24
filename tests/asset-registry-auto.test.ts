import { afterEach, describe, expect, it, vi } from 'vitest';

const sent: unknown[][] = [];
let accepting = true;
vi.mock('../packages/sdk/src/assets', () => ({
  createAssetRegistry: () => ({
    register(batch: unknown[]) {
      if (!accepting) return false;
      sent.push(batch);
      return true;
    },
  }),
}));

import { startAssetRegistration } from '../packages/sdk/src/asset-registration';

const config = { app: { id: 'app.id' } } as never;

function bundlerRegistry(count: number) {
  const assets: Array<Record<string, unknown>> = [];
  const registry = {
    registerAsset(asset: Record<string, unknown>) {
      return assets.push(asset);
    },
    getAssetByID: (id: number) => assets[id - 1],
  };
  for (let index = 0; index < count; index++) {
    registry.registerAsset({
      name: 'img' + index,
      type: 'png',
      scales: [1, 2],
      width: 4,
      height: 5,
    });
  }
  return registry;
}

afterEach(() => {
  sent.length = 0;
  accepting = true;
  vi.useRealTimers();
});

describe('startAssetRegistration', () => {
  it('reports assets registered before and after it started, in batches of 20', async () => {
    vi.useFakeTimers();
    const registry = bundlerRegistry(25);
    expect(startAssetRegistration(() => registry, { config })).toBe(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(sent[0]).toHaveLength(20);
    registry.registerAsset({ name: 'late', type: 'jpg', scales: [1] });
    await vi.advanceTimersByTimeAsync(1000);
    expect(sent.flat()).toHaveLength(26);
    expect(sent.flat().at(-1)).toMatchObject({ id: '26', name: 'late', type: 'jpg' });
  });

  it('keeps entries queued while the connection refuses them', async () => {
    vi.useFakeTimers();
    accepting = false;
    startAssetRegistration(() => bundlerRegistry(2), { config });
    await vi.advanceTimersByTimeAsync(3000);
    expect(sent).toHaveLength(0);
    accepting = true;
    await vi.advanceTimersByTimeAsync(1000);
    expect(sent.flat()).toHaveLength(2);
  });

  it('does nothing when the module is not a registry', () => {
    expect(startAssetRegistration(() => ({}), { config })).toBe(false);
  });
});
