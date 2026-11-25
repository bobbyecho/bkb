import { afterEach, expect, it, vi } from 'vitest';
import { installNetworkCapture, installAndroidNetworkCapture } from '../packages/sdk/src/network';
import type { NetworkCapture, NetworkEvent } from '../packages/sdk/src/network';
import { NetworkTestXhr } from './network-harness';
import { bodyPreview } from '../packages/sdk/src/network/privacy';
const captures: Array<Pick<NetworkCapture, 'dispose'>> = [];
afterEach(() => {
  for (const capture of captures.splice(0)) capture.dispose();
});
it('bounds XHR headers and JSON bodies and shows their values while forwarding original application values', () => {
  class Xhr extends NetworkTestXhr {}
  const events: NetworkEvent[] = [];
  const capture = installNetworkCapture({
    enabled: true,
    target: { XMLHttpRequest: Xhr },
    onEvent: (event) => events.push(event),
  });
  captures.push(capture);
  const xhr = new Xhr();
  xhr.open('POST', 'http://host/items?token=secret');
  xhr.setRequestHeader('Authorization', 'Bearer private');
  xhr.setRequestHeader('Content-Type', 'application/json');
  const input = JSON.stringify({ name: 'visible', password: 'hidden' });
  xhr.send(input);
  xhr.complete(201);
  expect(xhr.body).toBe(input);
  expect(xhr.requestHeaders['Authorization']).toBe('Bearer private');
  expect(events[0]?.request).toMatchObject({
    headers: { authorization: 'Bearer private' },
    body: { value: { name: 'visible', password: 'hidden' } },
  });
  expect(events[1]).toMatchObject({
    response: { headers: { 'set-cookie': 'private=value' }, body: { value: 'original body' } },
  });
  if (events[1]?.phase === 'end') expect(typeof events[1].durationMs).toBe('number');
  expect(bodyPreview('😀'.repeat(600)).state).toBe('omitted');
  expect(bodyPreview('password=hidden').value).toBe('password=hidden');
});
it('leaves response streams unread and unlocked while capturing headers and timing', async () => {
  const response = new Response('application body', {
    headers: { 'Content-Type': 'text/plain', 'Set-Cookie': 'private' },
  });
  const target = { fetch: () => Promise.resolve(response) };
  const events: NetworkEvent[] = [];
  const capture = installNetworkCapture({
    enabled: true,
    target,
    onEvent: (event) => events.push(event),
  });
  captures.push(capture);
  const result = await target.fetch();
  expect(result === response).toBe(true);
  expect(response.bodyUsed).toBe(false);
  expect(response.body?.locked).toBe(false);
  expect(events[1]).toMatchObject({
    boundary: 'headers',
    response: {
      headers: { 'set-cookie': 'private' },
      body: { state: 'omitted', reason: 'Stream body is not read' },
    },
  });
  const text = await response.text();
  expect(text).toBe('application body');
});
it('contains native events within the optional bridge and disposes pending requests exactly once', () => {
  let receive: ((value: unknown) => void) | undefined;
  const bridge = { version: 1, start: vi.fn(), stop: vi.fn() };
  const remove = vi.fn();
  const events: NetworkEvent[] = [];
  const capture = installAndroidNetworkCapture({
    enabled: true,
    bridge,
    subscribe: (callback) => {
      receive = callback;
      return remove;
    },
    onEvent: (event) => events.push(event),
  });
  captures.push(capture);
  receive?.({
    phase: 'start',
    requestId: 'native',
    timestamp: 1,
    method: 'GET',
    url: 'https://u:p@host/items?token=private',
  });
  receive?.({ phase: 'end', requestId: 'other', timestamp: 2, outcome: 'response' });
  capture.dispose();
  capture.dispose();
  expect(events).toMatchObject([
    { phase: 'start', url: 'https://u:p@host/items?token=private', transport: 'android-okhttp' },
    { phase: 'end', outcome: 'interrupted' },
  ]);
  expect(bridge.stop).toHaveBeenCalledTimes(1);
  expect(remove).toHaveBeenCalledTimes(1);
});
