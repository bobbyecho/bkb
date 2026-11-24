import { expect, it } from 'vitest';
import {
  androidDevices,
  androidIdentity,
  avdTitle,
  parseProperties,
} from '../packages/agent/src/devices';

it('reads brand, model and Android version from an emulator profile', () => {
  const properties = parseProperties(
    [
      '[ro.boot.qemu.avd_name]: [pixel_9_pro_android_16]',
      '[ro.product.model]: [sdk_gphone64_arm64]',
      '[ro.product.manufacturer]: [Google]',
      '[ro.build.version.release]: [16]',
    ].join('\n'),
  );
  expect(androidIdentity(properties, 'pixel_9_pro')).toEqual({
    name: 'Pixel 9 Pro',
    osVersion: '16',
  });
  expect(androidIdentity(properties)).toEqual({ name: 'Pixel 9 Pro', osVersion: '16' });
});

it('names a physical phone by its market name, adding the brand when missing', () => {
  const phone = (extra: Record<string, string>): Record<string, string> => ({
    'ro.build.version.release': '14',
    ...extra,
  });
  expect(
    androidIdentity(phone({ 'ro.product.model': 'Pixel 8', 'ro.product.manufacturer': 'Google' })),
  ).toEqual({ name: 'Pixel 8', osVersion: '14' });
  expect(
    androidIdentity(
      phone({ 'ro.product.model': 'SM-S918B', 'ro.product.manufacturer': 'samsung' }),
    ),
  ).toEqual({ name: 'Samsung SM-S918B', osVersion: '14' });
  expect(
    androidIdentity(
      phone({
        'ro.product.marketname': 'Galaxy S23 Ultra',
        'ro.product.model': 'SM-S918B',
        'ro.product.manufacturer': 'samsung',
      }),
    ),
  ).toEqual({ name: 'Samsung Galaxy S23 Ultra', osVersion: '14' });
  expect(androidIdentity({})).toBeUndefined();
});

it('turns an AVD name into a title', () => {
  expect(avdTitle('pixel_6_pro')).toBe('Pixel 6 Pro');
  expect(avdTitle('Medium_Phone_API_36')).toBe('Medium Phone');
});

it('exports a device lister', () => {
  expect(typeof androidDevices).toBe('function');
});
