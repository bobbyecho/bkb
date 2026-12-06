import {
  SQLITE_BLOB_PREVIEW_BYTES,
  SQLITE_CELL_CHARACTERS,
} from '../../../protocol/src/sqlite-provider';
import type { SqliteCell } from '../../../protocol/src/sqlite-provider';
import { textOf } from './patch';

function hex(bytes: Uint8Array): string {
  let text = '';
  const count = Math.min(bytes.length, SQLITE_BLOB_PREVIEW_BYTES);
  for (let index = 0; index < count; index += 1) {
    const byte = bytes[index] ?? 0;
    text += (byte < 16 ? '0' : '') + byte.toString(16);
  }
  return text;
}

// The bytes of a BLOB as the libraries return them: expo-sqlite a Uint8Array, op-sqlite an
// ArrayBuffer, others any typed array view.
function blobBytes(value: unknown): Uint8Array | null {
  if (value instanceof Uint8Array) return value;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (ArrayBuffer.isView(value))
    return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  return null;
}

function text(value: string, limit: number): SqliteCell {
  return { kind: 'text', value: value.slice(0, limit), length: value.length };
}

// An integer beyond Number.MAX_SAFE_INTEGER as its decimal digits (a library that returns a
// bigint keeps every digit; a number has already lost the last ones).
function integer(value: number | bigint): SqliteCell | null {
  const digits = typeof value === 'bigint' ? textOf(value) : value.toFixed(0);
  return /^-?\d{1,20}$/.test(digits) ? { kind: 'integer', value: digits } : null;
}

function numberCell(value: number): SqliteCell {
  if (!Number.isFinite(value)) return text(String(value), SQLITE_CELL_CHARACTERS);
  if (Number.isInteger(value) && !Number.isSafeInteger(value))
    return integer(value) ?? text(String(value), SQLITE_CELL_CHARACTERS);
  return value;
}

// One value as BKB shows it: text cut to `limit` characters with its full length, a BLOB as
// its size and first bytes in hex, a big integer as text. Values are shown as they are.
export function encodeCell(value: unknown, limit = SQLITE_CELL_CHARACTERS): SqliteCell {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') return numberCell(value);
  if (typeof value === 'bigint')
    return Number.isSafeInteger(Number(value))
      ? Number(value)
      : (integer(value) ?? text(textOf(value), limit));
  if (typeof value === 'string') return text(value, limit);
  if (typeof value === 'boolean') return value ? 1 : 0;
  const bytes = blobBytes(value);
  if (bytes) return { kind: 'blob', bytes: bytes.length, hex: hex(bytes) };
  return text(textOf(value), limit);
}
