// BKB-104 spike: Android Emulator gRPC frames and input, compared with adb screencap.
// Usage: node scripts/probes/emulator-grpc-spike.mjs [emulator-5554]
// Taps the given point (default: the RN 0.70 fixture's "Send custom event" button).
import grpc from '@grpc/grpc-js';
import protoLoader from '@grpc/proto-loader';
import { execFileSync } from 'node:child_process';
import { performance } from 'node:perf_hooks';
import { readFile, readdir, mkdir, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

const serial = process.argv[2] ?? 'emulator-5554';
const tap = { x: 640, y: 563 };

async function discover() {
  const directory = join(homedir(), 'Library/Caches/TemporaryItems/avd/running');
  for (const name of await readdir(directory)) {
    if (!name.endsWith('.ini')) continue;
    const fields = Object.fromEntries(
      (await readFile(join(directory, name), 'utf8'))
        .split('\n')
        .map((line) => line.split('='))
        .filter((pair) => pair.length >= 2)
        .map(([key, ...value]) => [key.trim(), value.join('=').trim()]),
    );
    if (`emulator-${fields['port.serial']}` === serial) return fields;
  }
  throw new Error('No running emulator discovery file for ' + serial);
}

function client(fields) {
  const protoDirectory = resolve(dirname(fields.cmdline.split('"')[1]), '../../lib');
  const definition = protoLoader.loadSync('emulator_controller.proto', {
    includeDirs: [protoDirectory],
    longs: Number,
    enums: String,
    defaults: true,
  });
  const { EmulatorController } = grpc.loadPackageDefinition(definition).android.emulation.control;
  const metadata = new grpc.Metadata();
  metadata.set('authorization', 'Bearer ' + fields['grpc.token']);
  return {
    stub: new EmulatorController(
      'localhost:' + fields['grpc.port'],
      grpc.credentials.createInsecure(),
      {
        'grpc.max_receive_message_length': 64 << 20,
      },
    ),
    metadata,
  };
}

const call = (api, method, request) =>
  new Promise((resolveCall, reject) => {
    const started = performance.now();
    api.stub[method](request, api.metadata, (error, response) =>
      error ? reject(error) : resolveCall({ response, ms: performance.now() - started }),
    );
  });

function stats(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const pick = (q) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  return {
    n: values.length,
    mean: round(mean),
    p50: round(pick(0.5)),
    p90: round(pick(0.9)),
    max: round(sorted.at(-1)),
  };
}
const round = (value) => Math.round(value * 10) / 10;

async function screenshots(api, format, width, height = 0) {
  const times = [];
  let bytes = 0;
  for (let index = 0; index < 10; index++) {
    const { response, ms } = await call(api, 'getScreenshot', { format, width, height });
    times.push(ms);
    bytes = response.image.length;
  }
  return { ...stats(times), bytes };
}

function adbScreencap() {
  const times = [];
  for (let index = 0; index < 10; index++) {
    const started = performance.now();
    execFileSync('adb', ['-s', serial, 'exec-out', 'screencap', '-p'], { maxBuffer: 64 << 20 });
    times.push(performance.now() - started);
  }
  return stats(times);
}

async function touch(api, x, y, pressure) {
  return call(api, 'sendTouch', { touches: [{ x, y, identifier: 0, pressure }] });
}

// Checksum of the fixture's "Events sent: N" text region (device pixels, RGB888 rows),
// so only the tap's visible effect counts as a change.
function sample(buffer, width) {
  const scale = width / 1280;
  let sum = 0;
  for (let y = Math.floor(860 * scale); y < 910 * scale; y += 1)
    for (let x = 0; x < 420 * scale; x += 1) sum = (sum * 31 + buffer[(y * width + x) * 3]) >>> 0;
  return sum;
}

// Streams frames while tapping; measures frame rate and tap-to-changed-frame latency.
async function streamWithTaps(api, width, seconds) {
  const frames = [];
  const taps = [];
  let shape;
  // The emulator scales only when both width and height are given.
  const height = Math.round((width * 2856) / 1280);
  const stream = api.stub.streamScreenshot({ format: 'RGB888', width, height }, api.metadata);
  stream.on('data', (image) => {
    shape ??= { width: image.format.width, height: image.format.height, bytes: image.image.length };
    frames.push({ at: performance.now(), sum: sample(image.image, image.format.width) });
  });
  stream.on('error', () => undefined);
  const started = performance.now();
  while (performance.now() - started < seconds * 1000) {
    await new Promise((resolveWait) => setTimeout(resolveWait, 500));
    const before = frames.at(-1)?.sum;
    const sent = performance.now();
    await touch(api, tap.x, tap.y, 1);
    await touch(api, tap.x, tap.y, 0);
    taps.push({ sent, before });
  }
  await new Promise((resolveWait) => setTimeout(resolveWait, 800));
  stream.cancel();
  const elapsed = (frames.at(-1).at - frames[0].at) / 1000;
  const changes = frames.filter((frame, index) => index && frame.sum !== frames[index - 1].sum);
  const reaction = taps
    .map(
      ({ sent, before }) =>
        frames.find((frame) => frame.at > sent && frame.sum !== before)?.at - sent,
    )
    .filter((value) => Number.isFinite(value));
  return {
    shape,
    frames: frames.length,
    fps: round(frames.length / elapsed),
    changedFrames: changes.length,
    tapToChangedFrame: stats(reaction),
  };
}

async function main() {
  const fields = await discover();
  const api = client(fields);
  const touches = [];
  for (let index = 0; index < 20; index++) {
    touches.push((await touch(api, 10, 10, 1)).ms);
    await touch(api, 10, 10, 0);
  }
  const result = {
    capturedAt: new Date().toISOString(),
    emulator: { version: fields['emulator.version'], avd: fields['avd.name'], serial },
    grpcPngFull: await screenshots(api, 'PNG', 0),
    grpcPng540: await screenshots(api, 'PNG', 540, 1204),
    grpcRgb540: await screenshots(api, 'RGB888', 540, 1204),
    adbScreencapPng: adbScreencap(),
    sendTouchRoundTrip: stats(touches),
    streamFullWithTaps: await streamWithTaps(api, 1280, 8),
    stream540WithTaps: await streamWithTaps(api, 540, 8),
    stream360WithTaps: await streamWithTaps(api, 360, 8),
  };
  const output = resolve('.bkb-local/evidence/device-stream-spike');
  await mkdir(output, { recursive: true });
  await writeFile(join(output, 'emulator-grpc.json'), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
  api.stub.close();
}

await main();
