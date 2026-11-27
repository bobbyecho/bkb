import React, { useEffect, useRef, useState } from 'react';
import { Button, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createLogger } from '@bkbdev/core';
import { createAsyncStorageProvider, createStorageDiagnostics } from '@bkbdev/core/storage';
import configuration from '../bkb.config.json';

const logger = createLogger({ ...configuration, enabled: __DEV__ && configuration.enabled });
const prefix = 'bkb-s9/' + configuration.tags.storageProbeId + '/';
const initial = [
  ['000-json', JSON.stringify({ message: 'native storage', count: 3 })],
  ['001-unicode', '日本語 🌿'],
  ['002-large', 'x'.repeat(9000)],
  ['003-auth.token', 's9-native-private-token'],
  ['004-counter', 'before'],
  ['005-missing', 'present'],
  ...Array.from({ length: 999 }, (_, index) => [
    'z-' + ('0000' + index).slice(-4),
    'item-' + index,
  ]),
].map(([key, value]) => [prefix + key, value]);

async function initialize(resources) {
  await AsyncStorage.multiSet(initial);
  const native = createAsyncStorageProvider(
    {
      getAllKeys: async () =>
        (await AsyncStorage.getAllKeys()).filter((key) => key.indexOf(prefix) === 0).sort(),
      multiGet: (keys) => {
        resources.reads++;
        return AsyncStorage.multiGet(keys);
      },
    },
    'S9 native',
  );
  const custom = {
    id: 'project-store',
    namespace: 'S9 custom',
    listKeys: () => Promise.resolve({ keys: ['failure', 'slow', 'unicode'], truncated: false }),
    readValues: async (keys) => {
      if (keys.indexOf('failure') >= 0) throw new Error('s9-private-provider-error');
      if (keys.indexOf('slow') >= 0) await new Promise((resolve) => setTimeout(resolve, 1500));
      return keys.map((key) => ({
        key,
        status: 'found',
        value: key === 'unicode' ? '日本語 🌿' : 'slow-completion',
      }));
    },
  };
  resources.client = createStorageDiagnostics(
    {
      ...configuration,
      enabled: __DEV__ && configuration.enabled,
      app: { ...configuration.app, name: configuration.app.name + ' Storage' },
    },
    [
      {
        provider: native,
        version: require('@react-native-async-storage/async-storage/package.json').version,
        enumeration: 'native-all-keys',
      },
      { provider: custom, version: '1', enumeration: 'provider-paged' },
    ],
  );
  logger.log('storage-ready', { keys: initial.length, prefix });
}
async function mutate(resources) {
  await AsyncStorage.setItem(prefix + '004-counter', 'after');
  await AsyncStorage.removeItem(prefix + '005-missing');
  resources.mutated = true;
  logger.log('storage-mutated', { applicationWrites: 2 });
}
async function audit(resources) {
  const current = new Map(await AsyncStorage.multiGet(initial.map(([key]) => key)));
  const unchanged = initial.every(([key, value]) => {
    if (resources.mutated && key === prefix + '004-counter') return current.get(key) === 'after';
    if (resources.mutated && key === prefix + '005-missing') return current.get(key) === null;
    return current.get(key) === value;
  });
  return { unchanged, readCalls: resources.reads };
}
async function finish(resources) {
  const report = await audit(resources);
  await AsyncStorage.multiRemove(initial.map(([key]) => key));
  resources.client.disposeProvider('project-store', 'S9 custom');
  resources.client.disconnect();
  logger.log('storage-finished', {
    ...report,
    cleanedKeys: initial.length,
  });
}
export default function StorageScenario() {
  const resources = useRef({ reads: 0, mutated: false });
  const [status, setStatus] = useState('Preparing native storage');
  useEffect(() => {
    initialize(resources.current)
      .then(() => setStatus('Storage scenario ready'))
      .catch((error) => setStatus(String(error)));
    return () => resources.current.client?.disconnect();
  }, []);
  return (
    <View style={{ padding: 24, gap: 16 }}>
      <Text style={{ fontSize: 16 }}>{status}</Text>
      <Button
        title="Mutate storage"
        onPress={() => mutate(resources.current).then(() => setStatus('Storage mutated by app'))}
      />
      <Button
        title="Verify storage reads"
        onPress={() =>
          audit(resources.current).then((report) => logger.log('storage-audited', report))
        }
      />
      <Button
        title="Finish storage scenario"
        onPress={() => finish(resources.current).then(() => setStatus('Storage scenario finished'))}
      />
    </View>
  );
}
