import { describe, expect, it } from 'vitest';
import type { ExplorerEntry } from '../packages/protocol/src/asset-explorer';
import { bytesLabel, fileTypes, visibleAssets } from '../apps/desktop/src/renderer/asset-list';

function asset(name: string, measuredBytes?: number): ExplorerEntry {
  const extension = name.split('.').pop() ?? '';
  const entry: ExplorerEntry = {
    id: name,
    name,
    extension,
    kind: extension === 'ttf' ? 'font' : 'image',
    variants: [{ scale: 1 }],
    observation: 'graph-member',
    byteBasis: 'unavailable',
    ...(measuredBytes === undefined ? {} : { measuredBytes }),
  };
  return entry;
}

const entries = [
  asset('logo.png', 40_000),
  asset('Poppins.ttf', 160_000),
  asset('icon.png', 900),
  asset('unknown.png'),
];
const all = { search: '', type: 'all', order: 'largest' };

describe('the Assets list', () => {
  it('orders by size either way, unknown sizes last', () => {
    expect(visibleAssets(entries, all).map((entry) => entry.name)).toEqual([
      'Poppins.ttf',
      'logo.png',
      'icon.png',
      'unknown.png',
    ]);
    const smallest = visibleAssets(entries, { ...all, order: 'smallest' });
    expect(smallest.map((entry) => entry.name)).toEqual([
      'icon.png',
      'logo.png',
      'Poppins.ttf',
      'unknown.png',
    ]);
  });

  it('filters by file type and search', () => {
    expect(visibleAssets(entries, { ...all, type: 'ttf' }).map((entry) => entry.name)).toEqual([
      'Poppins.ttf',
    ]);
    expect(visibleAssets(entries, { ...all, search: 'LOGO' }).map((entry) => entry.name)).toEqual([
      'logo.png',
    ]);
    expect(fileTypes(entries)).toEqual(['png', 'ttf']);
  });

  it('shows sizes in B, kB or MB', () => {
    expect(bytesLabel(900)).toBe('900 B');
    expect(bytesLabel(40_000)).toBe('40.0 kB');
    expect(bytesLabel(3 * 1024 * 1024)).toBe('3.1 MB');
    expect(bytesLabel(-2048)).toBe('-2.0 kB');
    expect(bytesLabel(undefined)).toBe('Unavailable');
  });
});
