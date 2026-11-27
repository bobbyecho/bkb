import React, { useEffect } from 'react';
import { Button, ScrollView, StyleSheet, Text, View } from 'react-native';
import { QueryClient, QueryClientProvider, useMutation, useQuery } from 'react-query';
import { createLogger } from '@bkbdev/core';

// React Query alone, for the oldest React Native the SDK supports (0.62, React 16, JavaScriptCore).
// The client is created with plain code; the Babel plugin wraps it.
const logger = createLogger();
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let fetches = 0;

const queryClient = new QueryClient();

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
        <Todos />
      </ScrollView>
    </QueryClientProvider>
  );
}

const styles = StyleSheet.create({
  screen: { paddingTop: 64, paddingHorizontal: 24 },
  heading: { fontSize: 22, fontWeight: '600', marginBottom: 12 },
});
