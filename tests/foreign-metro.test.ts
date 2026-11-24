import { createServer } from 'node:http';
import type { Server } from 'node:http';
import { mkdtemp, writeFile, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import type { Project } from '../packages/protocol/src';
import { foreignMetro } from '../packages/agent/src/metro-process';
import { writePairingFile } from '../packages/agent/src/pairing-file';
import { appInstalled } from '../packages/agent/src/app-launch';

const servers: Server[] = [];
afterEach(async () => {
  for (const server of servers.splice(0)) await new Promise((done) => server.close(done));
});

async function metroFor(root: string | undefined): Promise<number> {
  const server = createServer((_request, response) => {
    response.writeHead(200, root ? { 'x-react-native-project-root': root } : {});
    response.end('packager-status:running');
  });
  servers.push(server);
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  return (server.address() as { port: number }).port;
}

const project = (root: string): Project => ({ root, name: 'app', id: 'p1', token: 't' }) as Project;

it('reports the project a Metro serves when it is not this one', async () => {
  const port = await metroFor('/work/other-app');
  expect(await foreignMetro(project('/work/this-app'), port)).toBe('/work/other-app');
});

it('accepts a Metro for this project and one that names no root', async () => {
  expect(await foreignMetro(project('/work/this-app'), await metroFor('/work/this-app'))).toBe(
    undefined,
  );
  expect(await foreignMetro(project('/work/this-app'), await metroFor(undefined))).toBe(undefined);
});

it('moves the saved Metro port off one another project is using', async () => {
  const root = await mkdtemp(join(tmpdir(), 'bkb-pair-'));
  try {
    await writeFile(
      join(root, 'bkb.config.json'),
      JSON.stringify({ projectId: 'p1', metro: { port: 8081 }, app: { id: 'com.example.app' } }),
    );
    const state = await writePairingFile(
      project(root),
      'ws://127.0.0.1:1',
      new Set(),
      new Set([8081]),
    );
    expect(state.metroPort).not.toBe(8081);
    const saved = JSON.parse(await readFile(join(root, 'bkb.config.json'), 'utf8')) as {
      metro: { port: number };
    };
    expect(saved.metro.port).toBe(state.metroPort);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it('checks whether the app is installed on an Android device', async () => {
  const device = { id: 'android:emulator-5554', platform: 'android' } as never;
  expect(
    await appInstalled(device, 'a.b', () => Promise.resolve('package:/data/app/base.apk')),
  ).toBe(true);
  expect(await appInstalled(device, 'a.b', () => Promise.resolve(''))).toBe(false);
  expect(await appInstalled(device, 'a.b', () => Promise.reject(new Error('exit 1')))).toBe(false);
});
