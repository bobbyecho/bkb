import { resolve } from 'node:path';

const fixtures = {
  'rn-062': { version: '0.62.3', engine: 'jsc', appId: 'com.bkblegacy', port: 8087 },
  'rn-070': { version: '0.70.15', engine: 'hermes', appId: 'com.bkbhermes', port: 8088 },
  'expo-058': {
    version: '0.88.1',
    engine: 'hermes',
    appId: 'dev.bkb.expo58',
    port: 8089,
    expo: '58.0.26',
  },
};

export function selectFixture(name) {
  if (!Object.hasOwn(fixtures, name)) throw new Error('Choose rn-062, rn-070, or expo-058.');
  const fixture = fixtures[name];
  return {
    ...fixture,
    name,
    root: resolve('fixtures', name),
    apk: resolve('fixtures', name, 'android/app/build/outputs/apk/debug/app-debug.apk'),
    metroArgs: fixture.expo
      ? [
          'node_modules/expo/bin/cli',
          'start',
          '--dev-client',
          '--localhost',
          '--port',
          String(fixture.port),
          '--max-workers',
          '2',
        ]
      : [
          'node_modules/react-native/cli.js',
          'start',
          '--port',
          String(fixture.port),
          '--max-workers',
          '2',
          '--reset-cache',
        ],
  };
}
