import {
  QueryClient as Client3,
  QueryObserver as Observer3,
  MutationObserver as Mutation3,
} from 'react-query3/core';
import {
  QueryClient as Client4,
  QueryObserver as Observer4,
  MutationObserver as Mutation4,
} from 'query-core4';
import {
  QueryClient as Client5,
  QueryObserver as Observer5,
  MutationObserver as Mutation5,
} from 'query-core5';
import type { QueryClientLike } from '../packages/plugins/react-query/src/types';

// The test-only parts of a client beyond what the plugin reads.
export interface TestClient extends QueryClientLike {
  setQueryData: (key: unknown[], data: unknown) => unknown;
  removeQueries: (filters: object) => void;
}

export interface Library {
  name: string;
  create: () => TestClient;
  observe: (client: TestClient, options: object) => () => void;
  mutate: (client: TestClient, options: object, variables: unknown) => Promise<unknown>;
}

export const libraries: Library[] = [
  {
    name: 'react-query 3',
    create: () => new Client3() as never,
    observe: (client, options) =>
      new Observer3(client as never, options).subscribe(() => undefined),
    mutate: (client, options, variables) =>
      new Mutation3(client as never, options).mutate(variables as never),
  },
  {
    name: 'query-core 4',
    create: () => new Client4() as never,
    observe: (client, options) =>
      new Observer4(client as never, options).subscribe(() => undefined),
    mutate: (client, options, variables) =>
      new Mutation4(client as never, options).mutate(variables as never),
  },
  {
    name: 'query-core 5',
    create: () => new Client5(),
    observe: (client, options) =>
      new Observer5(client as never, options as never).subscribe(() => undefined),
    mutate: (client, options, variables) =>
      new Mutation5(client as never, options).mutate(variables as never),
  },
];

export const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));
export const slowValue = (ms: number, value: unknown) => (): Promise<unknown> =>
  sleep(ms).then(() => value);
export const failing = (message: string) => (): Promise<never> =>
  Promise.reject(new Error(message));

// The plugin keeps its clients and its events on the global object; tests start from nothing.
export function resetQueryCacheHub(): void {
  for (const key of ['__BKB_QUERY_CLIENTS_V1__', '__BKB_QUERY_CACHE_EVENTS_V1__'])
    Reflect.deleteProperty(globalThis, key);
}

export function libraryNamed(name: string): Library {
  const found = libraries.find((candidate) => candidate.name === name);
  if (!found) throw new Error('Missing the ' + name + ' test library');
  return found;
}
