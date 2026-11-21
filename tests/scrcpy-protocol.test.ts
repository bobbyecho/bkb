import { describe, expect, it } from 'vitest';
import {
  TOUCH_DOWN,
  VideoStreamParser,
  keycodeMessage,
  textMessage,
  touchMessage,
} from '../apps/desktop/src/main/scrcpy-protocol';

describe('scrcpy control messages', () => {
  it('serialises a touch like the scrcpy v5.0.1 client test, with pointer 0', () => {
    expect([...touchMessage(TOUCH_DOWN, 100, 200, 1080, 1920, 1)]).toEqual([
      2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0x00, 0x00, 0x00, 0x64, 0x00, 0x00, 0x00, 0xc8, 0x04, 0x38,
      0x07, 0x80, 0xff, 0xff, 0, 0, 0, 1, 0, 0, 0, 1,
    ]);
  });

  it('serialises keycodes and text', () => {
    expect([...keycodeMessage(1, 66)]).toEqual([0, 1, 0, 0, 0, 0x42, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect([...textMessage('hi')]).toEqual([1, 0, 0, 0, 2, 0x68, 0x69]);
  });
});

describe('scrcpy video stream', () => {
  it('parses the preamble, session and media packets across chunk boundaries', () => {
    const session = Buffer.alloc(12);
    session[0] = 0x80;
    session.writeUInt32BE(540, 4);
    session.writeUInt32BE(1200, 8);
    const header = Buffer.alloc(12);
    header[0] = 0x40 | 0x20;
    header.writeUInt32BE(3, 8);
    const codec = Buffer.from('h264', 'ascii');
    const stream = Buffer.concat([
      Buffer.from([0]),
      Buffer.alloc(64),
      codec,
      session,
      header,
      Buffer.from([7, 8, 9]),
    ]);
    const parser = new VideoStreamParser();
    const events = [...parser.push(stream.subarray(0, 50)), ...parser.push(stream.subarray(50))];
    expect(parser.codec).toBe(0x68323634);
    expect(events).toEqual([
      { type: 'session', width: 540, height: 1200 },
      { type: 'packet', config: true, key: true, data: new Uint8Array([7, 8, 9]) },
    ]);
  });
});
