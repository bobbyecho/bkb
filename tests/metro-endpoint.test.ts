import { expect, it } from 'vitest';
import {
  resolveMetroDebuggerUrl,
  selectMetroDebuggerTargets,
} from '../packages/agent/src/metro-endpoint';

it('uses one reloadable debugger page per device rather than competing clients for one engine', () => {
  const descriptions = [
    {
      id: 'first-native',
      webSocketDebuggerUrl: 'ws://localhost:8088/inspector/debug?device=1&page=1',
    },
    {
      id: 'first-reloadable',
      webSocketDebuggerUrl: 'ws://localhost:8088/inspector/debug?device=1&page=-1',
    },
    {
      id: 'second-native',
      webSocketDebuggerUrl: 'ws://localhost:8088/inspector/debug?device=2&page=1',
    },
  ];
  expect(selectMetroDebuggerTargets(descriptions).map((target) => target.id)).toEqual([
    'first-reloadable',
    'second-native',
  ]);
});

it('normalizes Metro IPv6 and localhost advertisements to the registered loopback endpoint', () => {
  const endpoint = new URL('http://127.0.0.1:8088');
  for (const hostname of ['localhost', '[::1]', '127.0.0.1']) {
    const resolved = resolveMetroDebuggerUrl(
      `ws://${hostname}:8088/inspector/debug?device=1&page=2`,
      endpoint,
    );
    expect(resolved?.href).toBe('ws://127.0.0.1:8088/inspector/debug?device=1&page=2');
  }
});

it('does not cross a project port or authorize arbitrary remote and credential-bearing URLs', () => {
  const endpoint = new URL('http://127.0.0.1:8088');
  for (const address of [
    'ws://localhost:8089/debug',
    'ws://other.example:8088/debug',
    'ws://user:secret@localhost:8088/debug',
    'http://localhost:8088/debug',
  ]) {
    expect(resolveMetroDebuggerUrl(address, endpoint)).toBeUndefined();
  }
});

it('preserves an explicitly registered remote server without treating it as loopback', () => {
  const endpoint = new URL('https://metro.example:443');
  expect(resolveMetroDebuggerUrl('wss://metro.example/debug', endpoint)?.href).toBe(
    'wss://metro.example/debug',
  );
  expect(resolveMetroDebuggerUrl('ws://localhost/debug', endpoint)).toBeUndefined();
});
