import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { detectAppId } from '../packages/agent/src/app-id';
import { readPairingState, writePairingFile } from '../packages/agent/src/pairing-file';
import { DEFAULT_SDK_ENDPOINT } from '../packages/protocol/src/bkb-config';
import type { Project } from '../packages/protocol/src/models';

async function project(files: Record<string, string>): Promise<Project> {
  const root = await mkdtemp(join(tmpdir(), 'bkb-pairing-'));
  for (const [path, content] of Object.entries(files)) {
    await mkdir(join(root, path, '..'), { recursive: true });
    await writeFile(join(root, path), content);
  }
  return {
    id: 'project-id',
    workspaceId: 'workspace-id',
    name: 'Orders',
    root,
    framework: 'react-native',
    reactNativeVersion: '0.70.15',
    token: 'token-value-long-enough',
    metroEndpoints: [],
  };
}

const read = async (target: Project): Promise<Record<string, unknown>> =>
  JSON.parse(await readFile(join(target.root, 'bkb.config.json'), 'utf8')) as Record<
    string,
    unknown
  >;

describe('pairing file', () => {
  it('detects Android, Expo and iOS application IDs', async () => {
    const android = await project({
      'android/app/build.gradle': 'defaultConfig {\n applicationId "com.orders"\n}',
    });
    const expo = await project({
      'app.json': JSON.stringify({ expo: { ios: { bundleIdentifier: 'dev.orders' } } }),
    });
    const ios = await project({
      'ios/Orders.xcodeproj/project.pbxproj': 'PRODUCT_BUNDLE_IDENTIFIER = org.orders.app;',
    });
    expect(await detectAppId(android.root)).toBe('com.orders');
    expect(await detectAppId(expo.root)).toBe('dev.orders');
    expect(await detectAppId(ios.root)).toBe('org.orders.app');
  });

  it('writes a missing file with the detected app and current connection', async () => {
    const target = await project({
      'android/app/build.gradle': 'applicationId "com.orders"',
    });
    const state = await writePairingFile(target, 'ws://127.0.0.1:61478');
    expect(state.status).toBe('current');
    expect(await read(target)).toEqual({
      projectId: 'project-id',
      token: 'token-value-long-enough',
      app: { id: 'com.orders', name: 'Orders' },
      metro: { port: expect.any(Number) as number },
      connection: { endpoint: 'ws://127.0.0.1:61478' },
    });
  });

  it('leaves the endpoint out when the listener is on the default port', async () => {
    const target = await project({});
    await writePairingFile(target, DEFAULT_SDK_ENDPOINT);
    expect(Object.keys(await read(target)).sort()).toEqual(['app', 'metro', 'projectId', 'token']);
  });

  it('rewrites the earlier file shape for the same project and drops the old keys', async () => {
    const target = await project({
      'bkb.config.json': JSON.stringify({
        enabled: true,
        projectId: 'project-id',
        connection: { endpoint: 'ws://127.0.0.1:61478', token: 'token-value-long-enough' },
        app: { id: 'com.orders', name: 'Orders' },
        metro: { port: 8090 },
      }),
    });
    await writePairingFile(target, DEFAULT_SDK_ENDPOINT);
    expect(await read(target)).toEqual({
      projectId: 'project-id',
      token: 'token-value-long-enough',
      app: { id: 'com.orders', name: 'Orders' },
      metro: { port: 8090 },
    });
  });

  it("keeps the developer's own app name when it rewrites the file", async () => {
    const target = await project({
      'bkb.config.json': JSON.stringify({
        projectId: 'project-id',
        app: { id: 'com.orders', name: 'My Orders' },
      }),
    });
    await writePairingFile(target, DEFAULT_SDK_ENDPOINT);
    expect(await read(target)).toMatchObject({ app: { id: 'com.orders', name: 'My Orders' } });
  });

  it('never overwrites a pairing that belongs to another project', async () => {
    const foreign = await project({
      'bkb.config.json': JSON.stringify({ projectId: 'someone-else', token: 'x' }),
    });
    expect((await writePairingFile(foreign, 'ws://127.0.0.1:1')).status).toBe('foreign');
    expect((await read(foreign)).projectId).toBe('someone-else');
  });
});

describe('legacy pairing file', () => {
  it('renames bkb.local.json to bkb.config.json and keeps its content', async () => {
    const legacy = JSON.stringify({ projectId: 'project-id', token: 'old-token' });
    const target = await project({ 'bkb.local.json': legacy });
    const state = await writePairingFile(target, 'ws://127.0.0.1:9000');
    expect(state.migrated).toBe(true);
    expect(await read(target)).toMatchObject({ projectId: 'project-id' });
    await expect(readFile(join(target.root, 'bkb.local.json'), 'utf8')).rejects.toThrow();
  });

  it('leaves the old file alone when bkb.config.json already exists', async () => {
    const target = await project({
      'bkb.local.json': '{"enabled":false}',
      'bkb.config.json': JSON.stringify({ projectId: 'project-id' }),
    });
    const state = await writePairingFile(target, 'ws://127.0.0.1:9000');
    expect(state.migrated).toBeUndefined();
    expect(await readFile(join(target.root, 'bkb.local.json'), 'utf8')).toBe('{"enabled":false}');
  });
});

describe('metro port', () => {
  it('keeps a saved port, then a registered loopback Metro, then the first free port', async () => {
    const { chooseMetroPort } = await import('../packages/agent/src/metro-port');
    const free = (port: number): Promise<boolean> => Promise.resolve(port !== 8082);
    expect(await chooseMetroPort(8088, [], new Set(), free)).toBe(8088);
    expect(await chooseMetroPort(undefined, ['http://127.0.0.1:8090'], new Set(), free)).toBe(8090);
    expect(await chooseMetroPort(undefined, [], new Set([8081]), free)).toBe(8083);
  });

  it('treats a server on the IPv6 wildcard as taken', async () => {
    const { portFree } = await import('../packages/agent/src/metro-port');
    const { createServer } = await import('node:net');
    const server = createServer();
    await new Promise<void>((resolve) => server.listen(0, '::', resolve));
    const address = server.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    try {
      expect(await portFree(port)).toBe(false);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    expect(await portFree(port)).toBe(true);
  });
});

describe('pairing file state', () => {
  it('reports an earlier-shape file with a saved Metro port as outdated, then current after the rewrite', async () => {
    const old = {
      projectId: 'project-id',
      enabled: true,
      app: { id: 'com.orders', name: 'Orders' },
      metro: { port: 8082 },
      connection: { endpoint: 'ws://127.0.0.1:64130', token: 'token-value-long-enough' },
    };
    const target = await project({ 'bkb.config.json': JSON.stringify(old) });
    const before = await readPairingState(target, DEFAULT_SDK_ENDPOINT);
    expect(before).toMatchObject({ status: 'outdated', metroPort: 8082, appId: 'com.orders' });
    await writePairingFile(target, DEFAULT_SDK_ENDPOINT);
    expect(await readPairingState(target, DEFAULT_SDK_ENDPOINT)).toMatchObject({
      status: 'current',
      metroPort: 8082,
    });
  });

  it('reports a file as outdated when its endpoint or token is not what the listener writes', async () => {
    const file = (extra: object): Record<string, unknown> => ({
      projectId: 'project-id',
      token: 'token-value-long-enough',
      app: { id: 'com.orders', name: 'Orders' },
      ...extra,
    });
    const lan = 'ws://127.0.0.1:50000';
    const cases: Array<[object, string, string]> = [
      [{}, DEFAULT_SDK_ENDPOINT, 'current'],
      [{ connection: { endpoint: lan } }, lan, 'current'],
      [{ connection: { endpoint: lan } }, DEFAULT_SDK_ENDPOINT, 'outdated'],
      [{}, lan, 'outdated'],
      [{ token: 'another-token-long-enough' }, DEFAULT_SDK_ENDPOINT, 'outdated'],
    ];
    for (const [extra, endpoint, status] of cases) {
      const target = await project({ 'bkb.config.json': JSON.stringify(file(extra)) });
      expect((await readPairingState(target, endpoint)).status).toBe(status);
    }
  });
});
