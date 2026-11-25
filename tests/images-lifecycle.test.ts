import { expect, it } from 'vitest';
import { ImageLoadObserver } from '../packages/sdk/src/images/observer';
import { safelyObserve } from '../packages/sdk/src/images/callbacks';
import { imageSourceKey, imageSourcePreview } from '../packages/sdk/src/images/privacy';
import { acceptImageObservation } from '../packages/agent/src/images/loads';
import type { ImageObservation } from '../packages/protocol/src/image-provider';
import type { ImageLoad } from '../packages/protocol/src/images-workbench';

function observerHarness() {
  let now = 20;
  const events: ImageObservation[] = [];
  const observer = new ImageLoadObserver(
    {
      active: () => true,
      emit: (_provider, event) => events.push(event),
      subscribe: () => () => undefined,
    },
    'react-native-image',
    'instance',
    0,
    {
      uri: 'https://user:password@host/image.png?token=private#x',
      headers: { Authorization: 'secret' },
    },
    undefined,
    () => now,
  );
  observer.mount();
  return {
    observer,
    events,
    advance: () => {
      now = 55;
    },
  };
}
it('settles one terminal outcome, reports observed dimensions and omits unavailable native metadata', () => {
  const { observer, events, advance } = observerHarness();
  observer.start();
  observer.progress(5, 10);
  advance();
  safelyObserve(observer, 'react-native-image', 'onLoad', {
    nativeEvent: { source: { width: 30, height: 40 } },
  });
  observer.end();
  observer.fail();
  observer.dispose();
  expect(events.map((event) => event.kind)).toEqual([
    'images.started',
    'images.progress',
    'images.finished',
  ]);
  expect(events[0]).toMatchObject({
    source: { text: 'https://user:password@host/image.png?token=private#x' },
  });
  expect(events[2]).toMatchObject({
    outcome: 'succeeded',
    durationMs: 35,
    naturalSize: { width: 30, height: 40 },
  });
  expect(events[2]).not.toHaveProperty('cache');
  expect(events[2]).not.toHaveProperty('encodedBytes');
  expect(JSON.stringify(events)).not.toMatch(/Authorization|secret/);
});
it('distinguishes errors, missing success callbacks and source/unmount interruption without claiming cancellation', () => {
  const { observer, events } = observerHarness();
  observer.start();
  observer.fail();
  observer.start();
  observer.end();
  observer.start();
  observer.dispose('Image source changed');
  const outcomes = events.filter((event) => event.kind === 'images.finished');
  expect(outcomes.map((event) => event.outcome)).toEqual(['failed', 'incomplete', 'incomplete']);
  expect(outcomes[2]).toMatchObject({ reason: 'Image source changed' });
  observer.start();
  expect(events).toHaveLength(6);
});
it('does not invoke source getters or expose inline/local bytes and tracks header/source changes locally', () => {
  const source = Object.defineProperty({}, 'uri', {
    enumerable: true,
    get: () => {
      throw new Error('getter');
    },
  });
  expect(imageSourcePreview(source).status).toBe('unavailable');
  expect(imageSourceKey(source)).toContain('[accessor]');
  expect(imageSourcePreview('data:image/png;base64,private')).toEqual({
    status: 'available',
    format: 'text',
    text: 'data:image/png;base64,private',
  });
  expect(imageSourcePreview('file:///private/photo.jpg')).toMatchObject({
    text: 'file:///private/photo.jpg',
  });
  expect(imageSourceKey({ uri: 'https://host/a', headers: { token: 'a' } })).not.toEqual(
    imageSourceKey({ uri: 'https://host/a', headers: { token: 'b' } }),
  );
});
it('rejects orphan/stale/duplicate terminal events and regressive progress', () => {
  const loads: ImageLoad[] = [];
  const identity = { instanceId: 'i', sourceRevision: 1, loadId: 'l' };
  expect(
    acceptImageObservation(
      loads,
      { kind: 'images.finished', ...identity, outcome: 'succeeded' },
      0,
    ),
  ).toBe(false);
  expect(
    acceptImageObservation(
      loads,
      {
        kind: 'images.started',
        ...identity,
        source: { status: 'available', format: 'text', text: 'https://host/a?token=secret' },
      },
      1,
    ),
  ).toBe(true);
  expect(
    acceptImageObservation(
      loads,
      { kind: 'images.progress', ...identity, sourceRevision: 0, loadedBytes: 5 },
      2,
    ),
  ).toBe(false);
  acceptImageObservation(loads, { kind: 'images.progress', ...identity, loadedBytes: 10 }, 3);
  expect(
    acceptImageObservation(loads, { kind: 'images.progress', ...identity, loadedBytes: 5 }, 4),
  ).toBe(false);
  acceptImageObservation(loads, { kind: 'images.finished', ...identity, outcome: 'succeeded' }, 5);
  expect(
    acceptImageObservation(
      loads,
      { kind: 'images.finished', ...identity, outcome: 'failed', reason: 'late' },
      6,
    ),
  ).toBe(false);
  expect(loads[0]).toMatchObject({ source: 'https://host/a?token=secret', outcome: 'succeeded' });
});
it('keeps Expo cache events separate from RN callbacks without interpreting none as network transfer', () => {
  const { observer, events } = observerHarness();
  observer.start();
  safelyObserve(observer, 'expo-image', 'onLoad', {
    cacheType: 'disk',
    source: { width: 1, height: 2 },
  });
  expect(events[1]).toMatchObject({ cache: 'disk', naturalSize: { width: 1, height: 2 } });
  observer.start();
  safelyObserve(observer, 'expo-image', 'onLoad', {
    cacheType: 'none',
    source: { width: 1, height: 2 },
  });
  expect(events[3]).not.toHaveProperty('cache');
});

it('snapshots source metadata before React Native replaces descriptors during development freezing', () => {
  const source = { uri: 'https://host/original.png?token=private' };
  const events: ImageObservation[] = [];
  const observer = new ImageLoadObserver(
    {
      active: () => true,
      emit: (_provider, event) => events.push(event),
      subscribe: () => () => undefined,
    },
    'react-native-image',
    'i',
    0,
    source,
  );
  Object.defineProperty(source, 'uri', {
    get: () => {
      throw new Error('Native development guard');
    },
  });
  observer.mount();
  observer.start();
  expect(events[0]).toMatchObject({ source: { text: 'https://host/original.png?token=private' } });
  expect(observer.matchesSource('https://host/stale.png')).toBe(false);
  observer.dispose();
});
