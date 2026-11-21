import { describe, expect, it } from 'vitest';
import {
  PortForwarding,
  forwardedPorts,
  parseReverseList,
} from '../packages/agent/src/port-forwarding';
import type { Device, Project } from '../packages/protocol/src/models';

const device: Device = {
  id: 'android:emulator-5554',
  name: 'Pixel',
  platform: 'android',
  kind: 'emulator',
  status: 'connected',
};

describe('port forwarding', () => {
  it('reads existing reverse mappings', () => {
    expect(parseReverseList('host-16 tcp:8081 tcp:8081\nhost-16 tcp:9000 tcp:9001\n')).toEqual(
      new Set([8081, 9000]),
    );
  });

  it('collects the SDK port and loopback Metro ports only', () => {
    const projects = [
      { metroEndpoints: ['http://127.0.0.1:8088', 'http://192.168.1.4:8089'] },
    ] as Project[];
    expect(forwardedPorts('ws://127.0.0.1:61478', projects)).toEqual([61478, 8088]);
  });

  it('adds missing mappings, keeps existing ones and removes only its own', async () => {
    const calls: string[] = [];
    const forwarding = new PortForwarding((_command, args) => {
      calls.push(args.slice(2).join(' '));
      return Promise.resolve(args.includes('--list') ? 'host-16 tcp:8088 tcp:8088\n' : '');
    });
    await forwarding.sync([device, { ...device, id: 'ios:x', platform: 'ios' }], [61478, 8088]);
    await forwarding.release();
    expect(calls).toEqual([
      'reverse --list',
      'reverse tcp:61478 tcp:61478',
      'reverse --remove tcp:61478',
    ]);
  });
});
