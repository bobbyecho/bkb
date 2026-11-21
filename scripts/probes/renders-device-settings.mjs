import { android } from './android.mjs';
const fields = [
  ['system', 'user_rotation'],
  ['system', 'accelerometer_rotation'],
  ['global', 'transition_animation_scale'],
];
export function renderDeviceSettings(serial) {
  const adb = android(serial);
  return fields.map(([namespace, key]) => ({
    namespace,
    key,
    value: adb(['shell', 'settings', 'get', namespace, key]).trim(),
  }));
}
export function restoreRenderDeviceSettings(serial, settings) {
  const adb = android(serial);
  for (const { namespace, key, value } of settings)
    adb([
      'shell',
      'settings',
      value === 'null' ? 'delete' : 'put',
      namespace,
      key,
      ...(value === 'null' ? [] : [value]),
    ]);
}
export function setMotionScale(serial, value) {
  android(serial)(['shell', 'settings', 'put', 'global', 'transition_animation_scale', value]);
}
