import React, { useEffect } from 'react';
import { Button, ScrollView, StyleSheet, Text, View } from 'react-native';
import { create } from 'zustand';
import { QueryClient, QueryClientProvider, useMutation, useQuery } from '@tanstack/react-query';
import { createLogger } from '@bkbdev/core';

// The state plugins in a real app: a zustand store and a React Query client that this file
// creates with plain code. The Babel plugin wraps both; nothing here mentions BKB's plugins.
const logger = createLogger();
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let fetches = 0;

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

const queryClient = new QueryClient();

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

function Todos() {
  const todos = useQuery({
    queryKey: ['todos', { page: 1 }],
    staleTime: 60000,
    queryFn: async () => {
      fetches += 1;
      logger.log('plugins-fetched', { fetches });
      await sleep(30);
      return [{ id: 1, title: 'Buy milk', password: 'hunter2' }];
    },
  });
  const add = useMutation({
    mutationKey: ['addTodo'],
    mutationFn: async (title) => {
      await sleep(30);
      return title;
    },
  });
  return (
    <View>
      <Text>{todos.data ? todos.data.length : 0} todos</Text>
      <Button title="Add todo" onPress={() => add.mutate('Buy bread')} />
    </View>
  );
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
    <QueryClientProvider client={queryClient}>
      <ScrollView contentContainerStyle={styles.screen}>
        <Text style={styles.heading}>BKB plugins probe</Text>
        <Cart />
        <Todos />
      </ScrollView>
    </QueryClientProvider>
  );
}

const styles = StyleSheet.create({
  screen: { paddingTop: 64, paddingHorizontal: 24, gap: 12 },
  heading: { fontSize: 22, fontWeight: '600' },
});
