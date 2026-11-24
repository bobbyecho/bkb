import { afterEach, expect, it } from 'vitest';
import { createEventHub } from '../packages/sdk/src/event-hub';

const KEY = '__BKB_TEST_EVENT_HUB__';
afterEach(() => Reflect.deleteProperty(globalThis, KEY));

it('holds early events for the first listener and delivers them once', () => {
  const hub = createEventHub<number>(KEY);
  hub.publish(1);
  hub.publish(2);
  const seen: number[] = [];
  const stop = hub.subscribe((event) => seen.push(event));
  hub.publish(3);
  expect(seen).toEqual([1, 2, 3]);
  stop();
  const again: number[] = [];
  hub.subscribe((event) => again.push(event))();
  expect(again).toEqual([]);
});

it('keeps only the newest early events and counts what it dropped', () => {
  const hub = createEventHub<number>(KEY, 3);
  for (let value = 1; value <= 5; value++) hub.publish(value);
  expect(hub.droppedCount()).toBe(2);
  const seen: number[] = [];
  hub.subscribe((event) => seen.push(event))();
  expect(seen).toEqual([3, 4, 5]);
});

it('shares its state between two hubs made with the same key', () => {
  const first = createEventHub<string>(KEY);
  const second = createEventHub<string>(KEY);
  first.publish('early');
  const seen: string[] = [];
  second.subscribe((event) => seen.push(event));
  first.publish('late');
  expect(seen).toEqual(['early', 'late']);
});

it('does not let a failing listener stop the others or the publisher', () => {
  const hub = createEventHub<number>(KEY);
  const seen: number[] = [];
  hub.subscribe(() => {
    throw new Error('listener failed');
  });
  hub.subscribe((event) => seen.push(event));
  expect(() => hub.publish(7)).not.toThrow();
  expect(seen).toEqual([7]);
});
