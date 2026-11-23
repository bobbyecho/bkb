import { describe, expect, it } from 'vitest';
import { defaultBounds, minimumSize, restoredBounds } from '../apps/desktop/src/main/window-bounds';

const laptop = { x: 0, y: 25, width: 1512, height: 920 };
const large = { x: 0, y: 0, width: 3008, height: 1692 };
const small = { x: 0, y: 0, width: 1024, height: 700 };

describe('window bounds', () => {
  it('uses 90% of the work area, capped, and centers it', () => {
    expect(defaultBounds(laptop)).toEqual({ x: 76, y: 71, width: 1361, height: 828 });
    expect(defaultBounds(large)).toMatchObject({ width: 1760, height: 1100 });
  });

  it('never asks for more than a small display offers', () => {
    expect(minimumSize(small)).toEqual({ width: 1024, height: 700 });
    expect(defaultBounds(small)).toEqual({ x: 0, y: 0, width: 1024, height: 700 });
  });

  it('restores a reachable saved window and enforces the minimum', () => {
    const saved = { x: 100, y: 80, width: 900, height: 600 };
    expect(restoredBounds(saved, [laptop], laptop)).toEqual({
      x: 100,
      y: 80,
      width: 1280,
      height: 800,
    });
  });

  it('falls back to the default when the saved display is gone', () => {
    const saved = { x: 4000, y: 100, width: 1400, height: 900 };
    expect(restoredBounds(saved, [laptop], laptop)).toEqual(defaultBounds(laptop));
    expect(restoredBounds(undefined, [laptop], laptop)).toEqual(defaultBounds(laptop));
  });
});
