import React, { useEffect } from 'react';
import { Button, ScrollView, StyleSheet, Text, View } from 'react-native';
import { create } from 'zustand';
import { createLogger } from '@bkbdev/core';

// Zustand alone, for React Native 0.70 with zustand 4. The store is created with plain code;
// the Babel plugin wraps it.
const logger = createLogger();
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export const useCartStore = create((set, get) => ({
  count: 0,
  items: [],
  token: 'a',
  addItem: () =>
    set((state) => ({
      count: state.count + 1,
      items: [...state.items, 'item ' + (state.count + 1)],
    })),
  setToken: () => set({ token: 'b' }),
  loadLater: async () => {
    await sleep(80);
    set({ count: get().count + 10 });
  },
  actions: { reset: () => set({ count: 0, items: [] }) },
}));

// A plain store made through a namespace call, which the Babel rule does not wrap: the baseline.
function burst() {
  const count = 2000;
  const plain = require('zustand/vanilla').createStore(() => ({ n: 0 }));
  let started = Date.now();
  for (let index = 0; index < count; index++) plain.setState({ n: index });
  const untrackedMs = Date.now() - started;
  started = Date.now();
  for (let index = 0; index < count; index++) useCartStore.setState({ count: index });
  const trackedMs = Date.now() - started;
  logger.log('plugins-burst', {
    count,
    untrackedMs,
    trackedMs,
    dropped: logger.getDroppedEventCount(),
  });
}

function Cart() {
  const count = useCartStore((state) => state.count);
  const { addItem, setToken, loadLater, actions } = useCartStore.getState();
  return (
    <View>
      <Text>Count {count}</Text>
      <Button title="Add item" onPress={addItem} />
      <Button title="Set token" onPress={setToken} />
      <Button title="Load later" onPress={loadLater} />
      <Button title="Reset store" onPress={actions.reset} />
      <Button title="Burst updates" onPress={burst} />
    </View>
  );
}

export default function App() {
  useEffect(() => {
    logger.log('plugins-mounted', {
      runtime: global.HermesInternal ? 'hermes' : 'jsc',
      fabric: Boolean(global.nativeFabricUIManager),
    });
  }, []);
  return (
    <ScrollView contentContainerStyle={styles.screen}>
      <Text style={styles.heading}>BKB plugins probe</Text>
      <Cart />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { paddingTop: 64, paddingHorizontal: 24, gap: 12 },
  heading: { fontSize: 22, fontWeight: '600' },
});
