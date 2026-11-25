import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import type { Server } from 'node:http';
import { promisify } from 'node:util';
import { afterEach, describe, expect, it } from 'vitest';
import {
  metroReach,
  supportsDnsResultOrder,
  withIpv4First,
} from '../packages/agent/src/metro-loopback';
import { requestTimeout } from '../apps/desktop/src/main/request-timeout';

const servers: Server[] = [];
afterEach(async () => {
  await Promise.all(
    servers.splice(0).map((server) => new Promise((resolve) => server.close(resolve))),
  );
});

// A stand-in Metro that answers /status on one address only.
async function fakeMetro(host: string): Promise<number> {
  const server = createServer((_request, response) => response.end('packager-status:running'));
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, host, resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('No port');
  return address.port;
}

describe('Metro loopback reach', () => {
  it('tells an IPv4 Metro, an IPv6-only Metro and no Metro apart', async () => {
    expect(await metroReach(await fakeMetro('127.0.0.1'))).toBe('ipv4');
    expect(await metroReach(await fakeMetro('::1'))).toBe('ipv6-only');
    const free = await fakeMetro('127.0.0.1');
    await new Promise((resolve) => servers.pop()?.close(resolve));
    expect(await metroReach(free)).toBe('none');
  });
});

describe('IPv4-first Node options for the Metro BKB starts', () => {
  it('adds the flag only for a Node that accepts it, once, after existing options', () => {
    expect(withIpv4First(undefined, '22.17.0')).toBe('--dns-result-order=ipv4first');
    expect(withIpv4First('--max-old-space-size=4096', '16.20.2')).toBe(
      '--max-old-space-size=4096 --dns-result-order=ipv4first',
    );
    expect(withIpv4First('--dns-result-order=verbatim', '22.17.0')).toBe(
      '--dns-result-order=verbatim',
    );
    expect(withIpv4First(undefined, '14.17.6')).toBeUndefined();
    expect(withIpv4First('--inspect', undefined)).toBe('--inspect');
  });

  it('knows which Node versions have --dns-result-order', () => {
    expect(supportsDnsResultOrder('14.18.0')).toBe(true);
    expect(supportsDnsResultOrder('14.21.3')).toBe(true);
    expect(supportsDnsResultOrder('14.17.6')).toBe(false);
    expect(supportsDnsResultOrder('16.3.0')).toBe(false);
    expect(supportsDnsResultOrder('16.4.0')).toBe(true);
    expect(supportsDnsResultOrder('v18.0.0')).toBe(true);
    expect(supportsDnsResultOrder('12.22.0')).toBe(false);
  });

  it('makes a server bound to localhost listen on 127.0.0.1', async () => {
    const script =
      "const s=require('net').createServer();" +
      "s.listen(0,'localhost',()=>{console.log(s.address().address);s.close();});";
    const { stdout } = await promisify(execFile)(process.execPath, ['-e', script], {
      env: { ...process.env, NODE_OPTIONS: withIpv4First(undefined, process.versions.node) },
    });
    expect(stdout.trim()).toBe('127.0.0.1');
  });
});

describe('agent request timeouts', () => {
  it('gives commands that wait for Metro longer than its 60-second wait', () => {
    expect(requestTimeout({ type: 'launch-app', projectId: 'p', deviceId: 'd' })).toBe(120000);
    expect(requestTimeout({ type: 'metro-process', projectId: 'p', action: 'start' })).toBe(120000);
    expect(requestTimeout({ type: 'scan-metro' })).toBe(20000);
  });
});
