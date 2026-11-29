import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { detectAppIds, detectIosScheme } from '../packages/agent/src/app-id';
import {
  readPairingState,
  setPairingApp,
  writePairingFile,
} from '../packages/agent/src/pairing-file';
import { CONFIG_SCHEMA_URL } from '../packages/protocol/src/bkb-config';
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

describe('application ID detection', () => {
  it('detects Android, Expo and iOS application IDs per platform', async () => {
    const android = await project({
      'android/app/build.gradle': 'defaultConfig {\n applicationId "com.orders"\n}',
    });
    const expo = await project({
      'app.json': JSON.stringify({
        expo: {
          android: { package: 'dev.orders.android' },
          ios: { bundleIdentifier: 'dev.orders' },
        },
      }),
    });
    const ios = await project({
      'ios/Orders.xcodeproj/project.pbxproj': 'PRODUCT_BUNDLE_IDENTIFIER = org.orders.app;',
    });
    expect(await detectAppIds(android.root)).toEqual({ android: 'com.orders' });
    expect(await detectAppIds(expo.root)).toEqual({
      android: 'dev.orders.android',
      ios: 'dev.orders',
    });
    expect(await detectAppIds(ios.root)).toEqual({ ios: 'org.orders.app' });
    expect(await detectIosScheme(ios.root)).toBe('Orders');
  });
});

describe('pairing file', () => {
  it('writes a missing file with the detected Android app and nothing BKB keeps itself', async () => {
    const target = await project({
      'android/app/build.gradle': 'applicationId "com.orders"',
    });
    const state = await writePairingFile(target);
    expect(state.status).toBe('current');
    expect(await read(target)).toEqual({
      $schema: CONFIG_SCHEMA_URL,
      version: 2,
      projectId: 'project-id',
      name: 'Orders',
      android: { id: 'com.orders', variant: 'debug' },
    });
    expect(state.metroPort).toBeGreaterThanOrEqual(8081);
    expect(state.metroPortSource).toBe('bkb');
  });

  it('writes both platforms with the default variant and configuration', async () => {
    const target = await project({
      'android/app/build.gradle': 'applicationId "com.orders"',
      'ios/Orders.xcodeproj/project.pbxproj': 'PRODUCT_BUNDLE_IDENTIFIER = org.orders.app;',
    });
    await writePairingFile(target);
    expect(await read(target)).toMatchObject({
      android: { id: 'com.orders', variant: 'debug' },
      ios: { id: 'org.orders.app', scheme: 'Orders', configuration: 'Debug' },
    });
  });

  it('writes a placeholder ID for each platform when none is found', async () => {
    const target = await project({});
    const state = await writePairingFile(target);
    expect(state.status).toBe('needs-app-id');
    expect(Object.keys(await read(target)).sort()).toEqual([
      '$schema',
      'android',
      'ios',
      'name',
      'projectId',
      'version',
    ]);
  });

  it("keeps the developer's own project name when it rewrites the file", async () => {
    const target = await project({
      'bkb.config.json': JSON.stringify({
        projectId: 'project-id',
        name: 'My Orders',
        android: { id: 'com.orders' },
      }),
    });
    await writePairingFile(target);
    expect(await read(target)).toMatchObject({ name: 'My Orders' });
  });

  it('never overwrites a pairing that belongs to another project', async () => {
    const foreign = await project({
      'bkb.config.json': JSON.stringify({ projectId: 'someone-else', token: 'x' }),
    });
    expect((await writePairingFile(foreign)).status).toBe('foreign');
    expect((await read(foreign)).projectId).toBe('someone-else');
  });
});

describe('pairing file build settings', () => {
  it('keeps the variant, scheme, configuration, env and preflight a file names', async () => {
    const settings = {
      android: { id: 'com.orders', variant: 'stagingDebug' },
      ios: { id: 'com.orders', scheme: 'OrdersStaging', configuration: 'Staging' },
      env: { APP_VARIANT: 'staging' },
      preflight: ['pnpm env:staging'],
    };
    const target = await project({
      'bkb.config.json': JSON.stringify({ projectId: 'project-id', name: 'Orders', ...settings }),
    });
    await writePairingFile(target);
    expect(await read(target)).toMatchObject(settings);
  });

  it('defaults a missing or invalid variant and configuration', async () => {
    const target = await project({
      'bkb.config.json': JSON.stringify({
        projectId: 'project-id',
        android: { id: 'com.orders', variant: 'bad variant' },
        ios: { id: 'com.orders' },
      }),
    });
    await writePairingFile(target);
    expect(await read(target)).toMatchObject({
      android: { variant: 'debug' },
      ios: { configuration: 'Debug' },
    });
  });
});

describe('legacy pairing file', () => {
  it('renames bkb.local.json to bkb.config.json and keeps its content', async () => {
    const legacy = JSON.stringify({ projectId: 'project-id', token: 'old-token' });
    const target = await project({ 'bkb.local.json': legacy });
    const state = await writePairingFile(target);
    expect(state.migrated).toBe(true);
    expect(await read(target)).toMatchObject({ projectId: 'project-id' });
    await expect(readFile(join(target.root, 'bkb.local.json'), 'utf8')).rejects.toThrow();
  });

  it('leaves the old file alone when bkb.config.json already exists', async () => {
    const target = await project({
      'bkb.local.json': '{"enabled":false}',
      'bkb.config.json': JSON.stringify({ projectId: 'project-id' }),
    });
    const state = await writePairingFile(target);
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
  it('reads an earlier-shape file as outdated, moves its port to BKB, and is current after the rewrite', async () => {
    const old = {
      projectId: 'project-id',
      enabled: true,
      token: 'token-value-long-enough',
      app: { id: 'com.orders', name: 'Orders' },
      metro: { port: 8082 },
      connection: { endpoint: 'ws://127.0.0.1:64130', token: 'token-value-long-enough' },
    };
    const target = await project({ 'bkb.config.json': JSON.stringify(old) });
    expect(await readPairingState(target)).toMatchObject({
      status: 'outdated',
      metroPort: 8082,
      metroPortSource: 'bkb',
      android: { id: 'com.orders' },
    });
    await writePairingFile(target);
    const rewritten = await read(target);
    expect(rewritten).not.toHaveProperty('metro');
    expect(rewritten).not.toHaveProperty('token');
    expect(rewritten).not.toHaveProperty('connection');
    target.metroPort = 8082;
    expect(await readPairingState(target)).toMatchObject({ status: 'current', metroPort: 8082 });
  });

  it('calls a file outdated only when it holds what BKB no longer writes', async () => {
    const file = (extra: object): Record<string, unknown> => ({
      version: 2,
      projectId: 'project-id',
      android: { id: 'com.orders' },
      ...extra,
    });
    const cases: Array<[object, string]> = [
      [{}, 'current'],
      [{ connection: { endpoint: 'ws://127.0.0.1:50000' } }, 'current'],
      [{ metro: { port: 8090 } }, 'current'],
      [{ token: 'token-value-long-enough' }, 'outdated'],
      [{ connection: { token: 'token-value-long-enough' } }, 'outdated'],
    ];
    for (const [extra, status] of cases) {
      const target = await project({ 'bkb.config.json': JSON.stringify(file(extra)) });
      expect((await readPairingState(target)).status).toBe(status);
    }
  });
});

describe('Metro port and listener address', () => {
  it('uses BKB’s own port, and a port the file names over it', async () => {
    const own = await project({
      'bkb.config.json': JSON.stringify({ projectId: 'project-id', android: { id: 'com.orders' } }),
    });
    own.metroPort = 8085;
    expect(await readPairingState(own)).toMatchObject({ metroPort: 8085, metroPortSource: 'bkb' });
    const forced = await project({
      'bkb.config.json': JSON.stringify({
        projectId: 'project-id',
        android: { id: 'com.orders' },
        metro: { port: 8090 },
      }),
    });
    forced.metroPort = 8085;
    expect(await readPairingState(forced)).toMatchObject({
      metroPort: 8090,
      metroPortSource: 'file',
    });
    await writePairingFile(forced);
    expect(await read(forced)).toMatchObject({ metro: { port: 8090 } });
  });

  it('keeps a developer’s address override and never writes one itself', async () => {
    const target = await project({
      'bkb.config.json': JSON.stringify({
        projectId: 'project-id',
        android: { id: 'com.orders' },
        connection: { endpoint: 'ws://10.0.0.2:8347' },
      }),
    });
    await writePairingFile(target);
    expect(await read(target)).toMatchObject({ connection: { endpoint: 'ws://10.0.0.2:8347' } });
    const fresh = await project({});
    await writePairingFile(fresh);
    expect(await read(fresh)).not.toHaveProperty('connection');
  });
});

describe('pairing file format 2', () => {
  it('rewrites format 1 as format 2: one app block becomes a block per platform', async () => {
    const target = await project({
      'bkb.config.json': JSON.stringify({
        enabled: true,
        projectId: 'project-id',
        token: 'token-value-long-enough',
        connection: { endpoint: 'ws://127.0.0.1:61478', token: 'token-value-long-enough' },
        app: { id: 'com.orders', name: 'Orders app', variant: 'stagingDebug' },
        metro: { port: 8090 },
      }),
    });
    await writePairingFile(target);
    expect(await read(target)).toEqual({
      $schema: CONFIG_SCHEMA_URL,
      version: 2,
      projectId: 'project-id',
      name: 'Orders app',
      android: { id: 'com.orders', variant: 'stagingDebug' },
      ios: { id: 'com.orders', configuration: 'Debug' },
    });
  });

  it('treats a file of version 1 as outdated and a hand-written format 2 file as current', async () => {
    const v1 = await project({
      'bkb.config.json': JSON.stringify({
        version: 1,
        projectId: 'project-id',
        app: { id: 'com.orders' },
      }),
    });
    const v2 = await project({
      'bkb.config.json': JSON.stringify({ projectId: 'project-id', android: { id: 'com.orders' } }),
    });
    expect((await readPairingState(v1)).status).toBe('outdated');
    expect((await readPairingState(v2)).status).toBe('current');
  });

  it('adds the schema link and version when it changes a file', async () => {
    const target = await project({
      'bkb.config.json': JSON.stringify({ projectId: 'project-id', android: { id: 'com.orders' } }),
    });
    await setPairingApp(target, { android: { variant: 'stagingDebug' } });
    expect(await read(target)).toMatchObject({
      $schema: CONFIG_SCHEMA_URL,
      version: 2,
      android: { id: 'com.orders', variant: 'stagingDebug' },
    });
  });
});
