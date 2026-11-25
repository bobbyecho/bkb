import { describe, expect, it } from 'vitest';
import type { Device, Project, Target } from '../packages/protocol/src/models';
import { bundleOriginSchema } from '../packages/protocol/src/index';
import { devicesOnMetro } from '../packages/agent/src/metro-devices';
import { mergeMetroServers } from '../packages/agent/src/metro-servers';
import { readBundleOrigin } from '../packages/sdk/src/bundle-origin';

const pixel: Device = {
  id: 'emulator-5554',
  name: 'Pixel 9 Pro',
  platform: 'android',
  kind: 'emulator',
  status: 'connected',
  osVersion: '16',
};
const phone: Device = {
  id: 'ios-1',
  name: 'iPhone 16',
  platform: 'ios',
  kind: 'simulator',
  status: 'connected',
  osVersion: '18.2',
};

const target = (id: string, overrides: Partial<Target>): Target => ({
  id,
  projectId: 'p',
  workspaceId: 'w',
  runtimeInstanceId: id,
  appId: 'app',
  name: 'App',
  source: 'sdk',
  status: 'connected',
  ...overrides,
});

const local = (host: string): boolean =>
  ['127.0.0.1', 'localhost', '10.0.2.2', '192.168.1.5'].includes(host);

describe('devices served by a Metro', () => {
  it('matches two Metros of one project by the port each app loaded its bundle from', () => {
    const targets = [
      target('a', { bundleOrigin: 'http://localhost:8081', deviceId: pixel.id }),
      target('b', { bundleOrigin: 'http://127.0.0.1:8082', deviceId: phone.id }),
    ];
    expect(devicesOnMetro(8081, targets, [pixel, phone], local)).toEqual([
      'Pixel 9 Pro · Android 16',
    ]);
    expect(devicesOnMetro(8082, targets, [pixel, phone], local)).toEqual(['iPhone 16 · iOS 18.2']);
  });

  it('lists several devices on one Metro once each, sorted, from the loopback, emulator and LAN hosts', () => {
    const targets = [
      target('a', { bundleOrigin: 'http://10.0.2.2:8081', deviceId: pixel.id }),
      target('b', {
        bundleOrigin: 'http://localhost:8081',
        binding: { deviceId: phone.id } as never,
      }),
      target('c', { bundleOrigin: 'http://192.168.1.5:8081', deviceId: pixel.id }),
    ];
    expect(devicesOnMetro(8081, targets, [pixel, phone], local)).toEqual([
      'Pixel 9 Pro · Android 16',
      'iPhone 16 · iOS 18.2',
    ]);
  });

  it('puts a device under no Metro when the origin is unknown, remote or not connected', () => {
    const targets = [
      target('a', { deviceId: pixel.id }),
      target('b', { bundleOrigin: 'http://metro.example.com:8081', deviceId: pixel.id }),
      target('c', {
        bundleOrigin: 'http://localhost:8081',
        deviceId: pixel.id,
        status: 'disconnected',
      }),
      target('d', { bundleOrigin: 'http://localhost:8081', source: 'metro' }),
      target('e', { bundleOrigin: 'http://localhost:8081', kind: 'bundler' }),
    ];
    expect(devicesOnMetro(8081, targets, [pixel], local)).toEqual([]);
  });

  it('names an app whose device is not identified instead of guessing a device', () => {
    const targets = [target('a', { name: 'Cashier', bundleOrigin: 'http://localhost:8081' })];
    expect(devicesOnMetro(8081, targets, [pixel], local)).toEqual([
      'Cashier (device not identified)',
    ]);
  });

  it('adds the devices to the merged Metro rows', () => {
    const project: Project = {
      id: 'p',
      workspaceId: 'w',
      name: 'app',
      root: '/work/app',
      framework: 'react-native',
      reactNativeVersion: '0.70.15',
      token: 't',
      metroEndpoints: ['http://127.0.0.1:8081', 'http://127.0.0.1:8082'],
    };
    const rows = mergeMetroServers({
      projects: [project],
      processes: [],
      reservations: new Map(),
      scan: undefined,
      stalledPorts: new Set(),
      targets: [target('a', { bundleOrigin: 'http://localhost:8082', deviceId: pixel.id })],
      devices: [pixel],
      isLocalHost: local,
    });
    expect(rows.find((row) => row.port === 8081)?.devices).toBeUndefined();
    expect(rows.find((row) => row.port === 8082)?.devices).toEqual(['Pixel 9 Pro · Android 16']);
  });
});

describe('the bundle origin the SDK reports', () => {
  it('keeps only scheme, host and port of the script URL, from either React Native shape', () => {
    const url = 'http://localhost:8081/index.bundle?platform=android&dev=true';
    expect(readBundleOrigin({ scriptURL: url })).toBe('http://localhost:8081');
    expect(readBundleOrigin({ getConstants: () => ({ scriptURL: url }) })).toBe(
      'http://localhost:8081',
    );
    expect(readBundleOrigin({ scriptURL: 'http://10.0.2.2:8082/index.bundle' })).toBe(
      'http://10.0.2.2:8082',
    );
  });

  it('reports nothing for an embedded bundle, a missing module or a throwing one', () => {
    expect(
      readBundleOrigin({ scriptURL: 'file:///data/app/index.android.bundle' }),
    ).toBeUndefined();
    expect(readBundleOrigin({ scriptURL: 'index.android.bundle' })).toBeUndefined();
    expect(readBundleOrigin(undefined)).toBeUndefined();
    expect(
      readBundleOrigin({
        getConstants: () => {
          throw new Error('no constants');
        },
      }),
    ).toBeUndefined();
  });

  it('is validated and bounded in the protocol', () => {
    expect(bundleOriginSchema.safeParse('http://localhost:8081').success).toBe(true);
    for (const bad of [
      'localhost:8081',
      'http://host/path',
      'http://host?x=1',
      'file:///a',
      'http://a b',
      'http://' + 'a'.repeat(300),
    ])
      expect(bundleOriginSchema.safeParse(bad).success, bad).toBe(false);
  });
});
