import { afterEach, expect, it, vi } from 'vitest';
import { installNetworkCapture } from '../packages/sdk/src/network';
import type { NetworkCapture, NetworkEvent } from '../packages/sdk/src/network';
import { NetworkTestXhr, nativeError } from './network-harness';
const captures: NetworkCapture[] = [];
afterEach(() => {
  captures
    .splice(0)
    .reverse()
    .forEach((capture) => capture.dispose());
});
function setup(fetch?: (...args: unknown[]) => Promise<Response>) {
  class Xhr extends NetworkTestXhr {}
  const target = { XMLHttpRequest: Xhr, fetch };
  const events: NetworkEvent[] = [];
  const onEvent = (event: NetworkEvent): void => {
    events.push(event);
  };
  const capture = installNetworkCapture({ enabled: true, target, onEvent });
  captures.push(capture);
  return { target, Xhr, events, onEvent, capture };
}
it('preserves fetch arguments, receiver, response and untouched bodies and reports the full URL', async () => {
  const response = new Response('original body', { status: 202 });
  const fetch = vi.fn(function (this: unknown) {
    expect(this).toBe(test.target);
    return Promise.resolve(response);
  });
  const test = setup(fetch);
  const init = { method: 'POST', body: 'exact body' };
  const result = await test.target.fetch?.call(
    test.target,
    'https://user:password@host/path?secret=yes#token',
    init,
  );
  expect(fetch).toHaveBeenCalledWith('https://user:password@host/path?secret=yes#token', init);
  expect(result).toBe(response);
  expect(response.bodyUsed).toBe(false);
  expect(await response.text()).toBe('original body');
  expect(test.events).toMatchObject([
    { phase: 'start', url: 'https://user:password@host/path?secret=yes#token', method: 'POST' },
    { phase: 'end', outcome: 'response', status: 202, boundary: 'headers' },
  ]);
  expect(test.events[0]?.requestId).toBe(test.events[1]?.requestId);
});
it('preserves native fetch failures and classifies cancellation with the original signal', async () => {
  const error = new Error('custom abort reason');
  const controller = new AbortController();
  const test = setup(() => Promise.reject(error));
  controller.abort(error);
  await expect(test.target.fetch?.('http://host', { signal: controller.signal })).rejects.toBe(
    error,
  );
  expect(test.events.at(-1)).toMatchObject({ outcome: 'abort' });
});
it('reports why a request failed: the XHR responseText of React Native and the fetch rejection', async () => {
  const test = setup(() => Promise.reject(new TypeError('Network request failed')));
  const xhr = new test.Xhr();
  xhr.open('POST', 'https://api.example.com/login');
  xhr.send('{}');
  xhr.fail(
    'error',
    'Unable to resolve host "api.example.com": No address associated with hostname',
  );
  const binary = new test.Xhr();
  binary.responseType = 'arraybuffer';
  binary.open('GET', 'https://api.example.com/file');
  binary.send();
  binary.fail('timeout', 'not read for a binary response type');
  await expect(test.target.fetch?.('https://api.example.com/items')).rejects.toThrow(TypeError);
  const ends = test.events.filter((event) => event.phase === 'end');
  expect(ends.map((event) => [event.outcome, event.error])).toEqual([
    ['error', 'Unable to resolve host "api.example.com": No address associated with hostname'],
    ['timeout', undefined],
    ['error', 'Network request failed'],
  ]);
});
it('captures one lifecycle for fetch implemented with synchronous XHR creation', async () => {
  let request: NetworkTestXhr | undefined;
  const test = setup(
    () =>
      new Promise<Response>((resolve) => {
        request = new test.Xhr();
        request.open('GET', 'http://host/polyfill');
        request.addEventListener('load', () => resolve(new Response('ok')));
        request.send();
      }),
  );
  const pending = test.target.fetch?.('http://host/polyfill');
  request?.complete();
  await pending;
  expect(test.events).toHaveLength(2);
  expect(test.events.every((event) => event.transport === 'fetch')).toBe(true);
});
it('correlates overlapping XHR instances, reuse, abort and timeout with one terminal event each', () => {
  const test = setup();
  const first = new test.Xhr();
  const second = new test.Xhr();
  first.open('POST', 'http://host/first');
  first.send('body');
  second.open('GET', 'http://host/second');
  second.send();
  first.abort();
  second.complete(503);
  first.open('GET', 'http://host/reuse');
  first.send();
  first.fail('timeout');
  expect(
    test.events.filter((event) => event.phase === 'end').map((event) => event.outcome),
  ).toEqual(['abort', 'response', 'timeout']);
  const starts = test.events.filter((event) => event.phase === 'start');
  expect(new Set(starts.map((event) => event.requestId)).size).toBe(3);
  for (const start of starts)
    expect(test.events.filter((event) => event.requestId === start.requestId)).toHaveLength(2);
});
it('keeps native open/send exceptions and reentrant load-handler reuse from merging requests', () => {
  const test = setup();
  const xhr = new test.Xhr();
  let reused = false;
  xhr.addEventListener('load', () => {
    if (!reused) {
      reused = true;
      xhr.open('GET', 'http://host/next');
      xhr.send();
    }
  });
  xhr.open('GET', 'http://host/first');
  xhr.send();
  expect(() => xhr.open('INVALID', 'http://host/invalid')).toThrow(nativeError);
  expect(() => xhr.send()).toThrow(nativeError);
  xhr.complete();
  xhr.complete(201);
  expect(test.events.filter((event) => event.phase === 'start')).toHaveLength(2);
  expect(test.events.filter((event) => event.phase === 'end')).toHaveLength(2);
  expect(test.events.filter((event) => event.phase === 'end')).toMatchObject([
    { outcome: 'response', status: 200 },
    { outcome: 'response', status: 201 },
  ]);
});

it('suppresses synchronous sink requests and contains disposal during a start callback', async () => {
  const target = { fetch: () => Promise.resolve(new Response('ok')) };
  const events: NetworkEvent[] = [];
  const capture = installNetworkCapture({
    enabled: true,
    target,
    onEvent: (event) => {
      events.push(event);
      if (event.phase === 'start') {
        void target.fetch();
        capture.dispose();
      }
    },
  });
  captures.push(capture);
  await target.fetch();
  expect(events).toMatchObject([{ phase: 'start' }, { phase: 'end', outcome: 'interrupted' }]);
});
it('installs once, contains sink errors and restores only hooks still owned by the capture', async () => {
  const test = setup(() => Promise.resolve(new Response('ok')));
  expect(installNetworkCapture({ enabled: true, target: test.target, onEvent: test.onEvent })).toBe(
    test.capture,
  );
  expect(
    installNetworkCapture({ enabled: true, target: test.target, onEvent: () => undefined }).status,
  ).toBe('unavailable');
  const replacement = () => Promise.resolve(new Response('replacement'));
  test.target.fetch = replacement;
  test.capture.dispose();
  expect(test.target.fetch).toBe(replacement);
  const target = { fetch: () => Promise.resolve(new Response('ok')) };
  const throwing = installNetworkCapture({
    enabled: true,
    target,
    onEvent: () => {
      throw new Error('sink');
    },
  });
  captures.push(throwing);
  await expect(target.fetch()).resolves.toBeInstanceOf(Response);
  expect(throwing.getDroppedEventCount()).toBe(2);
});
it('ends pending capture records on disposal without cancelling application requests', () => {
  const test = setup();
  const xhr = new test.Xhr();
  xhr.open('GET', 'http://host/pending');
  xhr.send();
  test.capture.dispose();
  expect(test.events.at(-1)).toMatchObject({ phase: 'end', outcome: 'interrupted' });
  xhr.complete();
  expect(xhr.responseText).toBe('original body');
  expect(test.events).toHaveLength(2);
});
it('does not read globals or event sinks when disabled and bounds active tracking', () => {
  const disabled = installNetworkCapture({
    enabled: false,
    get target(): object {
      throw new Error('target');
    },
    get onEvent(): (event: NetworkEvent) => void {
      throw new Error('sink');
    },
  });
  expect(disabled.status).toBe('disabled');
  const test = setup(() => new Promise(() => undefined));
  for (let index = 0; index < 140; index++) void test.target.fetch?.('http://host/pending');
  expect(test.events).toHaveLength(128);
  expect(test.capture.getDroppedEventCount()).toBe(12);
});
