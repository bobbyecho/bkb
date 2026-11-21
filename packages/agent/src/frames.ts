import type { RawData } from 'ws';

export function decodeFrame(frame: RawData): string {
  if (Buffer.isBuffer(frame)) return frame.toString('utf8');
  if (Array.isArray(frame)) return Buffer.concat(frame).toString('utf8');
  return Buffer.from(frame).toString('utf8');
}
