import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { jpegSize } from '../apps/desktop/src/main/simulator-stream';

describe('simulator frames', () => {
  it('reads JPEG dimensions from the start-of-frame marker', () => {
    const jpeg = Uint8Array.from([
      0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x0a, 0xec,
      0x04, 0xf2, 0x03,
    ]);
    expect(jpegSize(jpeg)).toEqual({ width: 1266, height: 2796 });
  });

  it('rejects data that is not a JPEG marker stream', async () => {
    expect(jpegSize(new Uint8Array(await readFile(new URL(import.meta.url))))).toBeUndefined();
  });
});
