import type { ExplorerVariantMeasurement } from '@bkb/protocol/asset-explorer';

export function rasterDimensions(
  bytes: Buffer,
  extension: string,
): { width: number; height: number } | undefined {
  if (
    extension === 'png' &&
    bytes.length >= 33 &&
    bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) &&
    bytes.toString('ascii', 12, 16) === 'IHDR'
  )
    return dimensions(bytes.readUInt32BE(16), bytes.readUInt32BE(20));
  if (
    extension === 'gif' &&
    bytes.length >= 13 &&
    /^GIF8[79]a$/.test(bytes.toString('ascii', 0, 6))
  )
    return dimensions(bytes.readUInt16LE(6), bytes.readUInt16LE(8));
  if (!/^jpe?g$/.test(extension) || bytes.length < 4 || bytes[0] !== 255 || bytes[1] !== 216)
    return;
  let offset = 2;
  for (let markers = 0; markers < 4096 && offset + 4 <= bytes.length; markers++) {
    if (bytes[offset] !== 255) return;
    while (bytes[offset] === 255 && offset < bytes.length) offset++;
    const marker = bytes[offset++];
    if (marker === undefined || marker === 217 || marker === 218 || offset + 2 > bytes.length)
      return;
    const length = bytes.readUInt16BE(offset);
    if (length < 2 || offset + length > bytes.length) return;
    if (
      [192, 193, 194, 195, 197, 198, 199, 201, 202, 203, 205, 206, 207].includes(marker) &&
      length >= 8
    )
      return dimensions(bytes.readUInt16BE(offset + 5), bytes.readUInt16BE(offset + 3));
    offset += length;
  }
  return undefined;
}
function dimensions(width: number, height: number): { width: number; height: number } | undefined {
  return width > 0 && height > 0 && width <= 1000000 && height <= 1000000
    ? { width, height }
    : undefined;
}
export function fontMetadata(bytes: Buffer, extension: string): ExplorerVariantMeasurement['font'] {
  if (bytes.length < 12) return;
  const signature = bytes.toString('ascii', 0, 4);
  if (
    extension === 'woff2' &&
    signature === 'wOF2' &&
    bytes.length >= 48 &&
    bytes.readUInt32BE(8) === bytes.length &&
    bytes.readUInt32BE(16) <= 8 * 1024 * 1024
  )
    return { format: 'WOFF2' };
  if (
    extension === 'woff' &&
    signature === 'wOFF' &&
    bytes.length >= 44 &&
    bytes.readUInt32BE(8) === bytes.length &&
    bytes.readUInt32BE(16) <= 8 * 1024 * 1024
  )
    return { format: 'WOFF' };
  if (!(
    (extension === 'ttf' && bytes.readUInt32BE(0) === 65536) ||
    (extension === 'otf' && signature === 'OTTO')
  ))
    return;
  const count = bytes.readUInt16BE(4);
  if (!count || count > 128 || 12 + count * 16 > bytes.length) return;
  let name: Buffer | undefined;
  for (let index = 0; index < count; index++) {
    const position = 12 + index * 16;
    const offset = bytes.readUInt32BE(position + 8);
    const length = bytes.readUInt32BE(position + 12);
    if (offset < 12 + count * 16 || offset + length > bytes.length) return;
    if (bytes.toString('ascii', position, position + 4) === 'name')
      name = bytes.subarray(offset, offset + length);
  }
  return { format: extension === 'ttf' ? 'TrueType' : 'OpenType', ...fontNames(name) };
}
function fontNames(table: Buffer | undefined): { family?: string; subfamily?: string } {
  if (!table || table.length < 6) return {};
  const count = table.readUInt16BE(2);
  const storage = table.readUInt16BE(4);
  if (count > 1024 || 6 + count * 12 > table.length || storage < 6 + count * 12) return {};
  const names = new Map<number, string>();
  for (let index = 0; index < count; index++) {
    const offset = 6 + index * 12;
    const platform = table.readUInt16BE(offset);
    const id = table.readUInt16BE(offset + 6);
    if (![0, 3].includes(platform) || ![1, 2, 16, 17].includes(id)) continue;
    const length = table.readUInt16BE(offset + 8);
    const start = storage + table.readUInt16BE(offset + 10);
    if (length > 512 || length % 2 || start + length > table.length) continue;
    const value = Buffer.from(table.subarray(start, start + length))
      .swap16()
      .toString('utf16le')
      .split('')
      .filter((character) => character.charCodeAt(0) >= 32 && character.charCodeAt(0) !== 127)
      .join('')
      .trim();
    if (value && !names.has(id)) names.set(id, value.slice(0, 256));
  }
  const family = names.get(16) ?? names.get(1);
  const subfamily = names.get(17) ?? names.get(2);
  return { ...(family ? { family } : {}), ...(subfamily ? { subfamily } : {}) };
}
