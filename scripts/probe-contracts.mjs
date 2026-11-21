import assert from 'node:assert/strict';
import { test } from 'node:test';
import { once } from 'node:events';
import { mkdtemp, readdir, readFile, rm, mkdir, writeFile, realpath } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { WebSocketServer } from 'ws';
import { probeRuntime } from './probes/cdp.mjs';
import { captureNativeEvidence } from './probes/native.mjs';

test('runtime probe only inspects identity and releases its remote object group', async () => {
  const server = new WebSocketServer({ host: '127.0.0.1', port: 0 });
  const methods = [];
  server.on('connection', (socket) =>
    socket.on('message', (frame) => {
      const request = JSON.parse(frame.toString());
      methods.push(request.method);
      if (request.method === 'Runtime.evaluate') {
        assert.match(request.params.expression, /HermesInternal/);
        assert.doesNotMatch(request.params.expression, /while\s*\(/);
      }
      socket.send(JSON.stringify({ id: request.id, result: {} }));
    }),
  );
  try {
    await once(server, 'listening');
    const { port } = server.address();
    const result = await probeRuntime({
      url: `ws://127.0.0.1:${port}`,
      origin: `http://127.0.0.1:${port}`,
    });
    assert.deepEqual(result, { runtime: { status: 'observed', result: {} } });
    assert.deepEqual(methods, [
      'Runtime.enable',
      'Debugger.enable',
      'Runtime.runIfWaitingForDebugger',
      'Runtime.evaluate',
      'Runtime.releaseObjectGroup',
    ]);
  } finally {
    for (const socket of server.clients) socket.terminate();
    await new Promise((resolve) => server.close(resolve));
  }
});

function nativeCommandFixture(changeProcess = false) {
  const processStat = (started) => `123 (fixture) S ${Array(18).fill('0').join(' ')} ${started}`;
  let statReads = 0;
  return (args) => {
    const command = args.join(' ');
    switch (command) {
      case 'shell pidof dev.bkb.fixture':
        return '123';
      case 'shell run-as dev.bkb.fixture cat /proc/123/status':
        return 'Uid:\t10001';
      case 'shell run-as dev.bkb.fixture cat /proc/123/stat':
        return processStat(changeProcess && statReads++ ? '457' : '456');
      case 'logcat --pid=123 -d -t 500':
        return 'BKB fixture button: fixture';
      case 'exec-out screencap -p':
        return Buffer.from('fixture image');
      case 'shell getprop ro.build.version.sdk':
        return '35';
      case 'shell getprop ro.product.cpu.abi':
        return 'arm64-v8a';
      default:
        throw new Error(`Unexpected native collection command: ${command}`);
    }
  };
}

test('native evidence retains process ownership, logs and screenshot without metric collection', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'bkb-native-contract-'));
  try {
    const result = await captureNativeEvidence(
      'serial',
      { appId: 'dev.bkb.fixture', name: 'fixture' },
      directory,
      nativeCommandFixture(),
    );
    assert.equal(result.pid, 123);
    assert.equal(result.uid, 10001);
    assert.equal(result.startedTicks, '456');
    assert.equal(result.fixtureConsoleObserved, true);
    assert.equal('memory' in result, false);
    assert.equal('energy' in result, false);
    assert.deepEqual((await readdir(directory)).sort(), [
      'android-logcat.txt',
      'android-preview.png',
    ]);
    assert.equal(
      await readFile(join(directory, 'android-logcat.txt'), 'utf8'),
      'BKB fixture button: fixture',
    );
    await assert.rejects(
      () =>
        captureNativeEvidence(
          'serial',
          { appId: 'dev.bkb.fixture', name: 'fixture' },
          directory,
          nativeCommandFixture(true),
        ),
      /process changed/,
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('recording active evidence archives the old observation and rejects legacy probe inputs', async () => {
  const directory = await realpath(await mkdtemp(join(tmpdir(), 'bkb-record-contract-')));
  const recordScript = resolve('scripts/record-probe.mjs');
  const evidence = join(directory, '.bkb-local/evidence');
  const manifestPath = join(directory, 'compatibility/verification.json');
  const filename = join(evidence, 'result.json');
  const historical = { fixture: 'fixture', observations: { reactProfiler: { status: 'limited' } } };
  const other = { fixture: 'other', observations: { nativeMemory: { status: 'limited' } } };
  const result = {
    passed: true,
    probeContractVersion: 2,
    fixture: 'fixture',
    metadata: {},
    native: { sdk: '35', abi: 'arm64-v8a', fixtureConsoleObserved: true },
    scenario: {
      firstMount: { payload: { fabric: false } },
      debuggerProbe: { status: 'unavailable' },
    },
    apk: { sha256: 'test-checksum' },
    engine: 'jsc',
    capturedAt: '2026-11-18T00:00:00Z',
  };
  try {
    await mkdir(evidence, { recursive: true });
    await mkdir(join(directory, 'compatibility'));
    await writeFile(
      manifestPath,
      JSON.stringify({ schemaVersion: 1, configurations: [historical, other] }),
    );
    await writeFile(filename, JSON.stringify(result));
    execFileSync(process.execPath, [recordScript, filename], { cwd: directory });
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
    assert.deepEqual(manifest.historicalConfigurations, [historical]);
    assert.deepEqual(
      manifest.configurations.find((entry) => entry.fixture === 'other'),
      other,
    );
    const entry = manifest.configurations.find((entry) => entry.fixture === 'fixture');
    assert.equal(entry.probeContractVersion, 2);
    assert.deepEqual(Object.keys(entry.observations).sort(), [
      'customSdk',
      'elementInspector',
      'nativeLogs',
      'preview',
      'runtimeConsole',
      'runtimeDiscovery',
      'runtimeIdentity',
      'sourceNavigation',
    ]);
    assert.deepEqual(await readdir(evidence), ['result.json']);
    await writeFile(filename, JSON.stringify({ ...result, probeContractVersion: 1 }));
    assert.throws(
      () =>
        execFileSync(process.execPath, [recordScript, filename], { cwd: directory, stdio: 'pipe' }),
      /Only successful version-2 probes/,
    );
    assert.deepEqual(JSON.parse(await readFile(manifestPath, 'utf8')), manifest);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
