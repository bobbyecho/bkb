import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { readFile } from 'node:fs/promises';
import inspectorTools from '../../apps/desktop/dist/inspector-tools.cjs';
import { probePreview } from './preview.mjs';
import { connectRuntime, discoverRuntimes } from './cdp.mjs';
import { android, emulator } from './android.mjs';
import { waitFor } from './process.mjs';

async function evaluate(client, expression) {
  const reply = await client.request('Runtime.evaluate', {
    expression,
    returnByValue: true,
    objectGroup: 'bkb-inspector-probe',
  });
  if (reply.exceptionDetails) throw new Error(JSON.stringify(reply.exceptionDetails));
  return reply.result?.value;
}

async function invokeProbe(client, nonce, method, args = []) {
  const requestId = randomUUID();
  const root = '(typeof globalThis !== "undefined" ? globalThis : this)';
  const reference = `${root}.__BKB_INSPECT_PROBE__`;
  const invocation = `${reference}.${method}(${[requestId, ...args].map((value) => JSON.stringify(value)).join(',')})`;
  const accepted = await evaluate(
    client,
    `(function(){ if (!${reference} || ${reference}.nonce !== ${JSON.stringify(nonce)}) return false;
      ${invocation};
      const root = ${root};
      const queue = root.__fbBatchedBridge && root.__fbBatchedBridge.flushedQueue();
      if (queue && root.nativeFlushQueueImmediate) root.nativeFlushQueueImmediate(queue);
      return true; })()`,
  );
  assert.equal(accepted, true, 'Inspector command must match the paired fixture runtime.');
  const reply = await waitFor(
    () => evaluate(client, `${reference} && ${reference}.reply`),
    (value) => value?.nonce === nonce && value.requestId === requestId,
    10000,
  );
  if (reply.error) throw new Error(reply.error);
  return reply.result;
}

function findNode(node, predicate) {
  if (predicate(node)) return node;
  for (const child of node.children ?? []) {
    const match = findNode(child, predicate);
    if (match) return match;
  }
}

async function readInspectorInput(client, fixture, mounted, serial, directory) {
  const geometry = await invokeProbe(client, mounted.payload.inspectorNonce, 'measure');
  const tree = emulator(serial, ['ax']);
  await writeFile(join(directory, 'inspector-tree.json'), JSON.stringify(tree, null, 2));
  const label = findNode(
    tree,
    (node) => node.packageName === fixture.appId && node.text === 'Inspect this component',
  );
  assert(label, 'The native target label must be visible.');
  const content = findNode(tree, (node) => node.resourceId === 'android:id/content');
  assert(content, 'The app content bounds must be observed, not assumed.');
  const { left, right, top, bottom } = label.bounds;
  return {
    geometry,
    contentBounds: content.bounds,
    labelBounds: label.bounds,
    pointPx: { x: (left + right) / 2, y: (top + bottom) / 2 },
  };
}

async function inspectPixelPoint(client, fixture, mounted, input, pointPx) {
  const { geometry, contentBounds } = input;
  const current = await invokeProbe(client, mounted.payload.inspectorNonce, 'measure');
  assert.deepEqual(current, geometry, 'The captured frame geometry is stale.');
  for (const axis of ['x', 'y']) assert(Number.isFinite(pointPx[axis]));
  const point = {
    x: (pointPx.x - contentBounds.left) / geometry.pixelRatio - geometry.root.pageX,
    y: (pointPx.y - contentBounds.top) / geometry.pixelRatio - geometry.root.pageY,
  };
  assert(
    point.x >= 0 && point.x < geometry.root.width && point.y >= 0 && point.y < geometry.root.height,
    'The selected point is outside the captured app root.',
  );
  const selection = await invokeProbe(client, mounted.payload.inspectorNonce, 'inspect', [
    point.x,
    point.y,
  ]);
  assert(selection.hierarchy.some((entry) => entry.name === 'InspectorTarget'));
  const frame = selection.frame;
  assert(frame.width > 0 && frame.height > 0);
  assert(
    point.x >= frame.left &&
      point.x <= frame.left + frame.width &&
      point.y >= frame.top &&
      point.y <= frame.top + frame.height,
  );
  const source = await inspectorTools.resolveProjectSource(
    fixture.root,
    selection.developmentSource,
  );
  const lines = (await readFile(source.file, 'utf8')).split(/\r?\n/);
  assert.equal(selection.developmentSource.file, 'InspectorTarget.js');
  assert(lines[source.line - 1].slice(source.column - 1).startsWith('<Text'));
  return { point, selection, source };
}

async function recordInspectorFailure(client, serial, directory) {
  const diagnostic = await evaluate(
    client,
    '(typeof globalThis !== "undefined" ? globalThis : this).__BKB_INSPECT_PROBE__.trace',
  );
  await writeFile(
    join(directory, 'inspector-failure.json'),
    JSON.stringify(diagnostic ?? null, null, 2),
  );
  await writeFile(
    join(directory, 'inspector-failure.log'),
    android(serial)(['shell', 'logcat', '-d', '-t', '200', '-s', 'ReactNativeJS', 'ReactNative']),
  );
}

export async function probeInspector(fixture, mounted, serial, directory) {
  const targets = await waitFor(
    () => discoverRuntimes(`http://127.0.0.1:${fixture.port}`),
    (candidates) => candidates.length > 0,
    15000,
  );
  assert.equal(targets.length, 1, 'Inspection requires one owned fixture runtime.');
  const client = await connectRuntime(targets[0]);
  try {
    await client.request('Runtime.enable');
    await client.request('Debugger.enable').catch(() => undefined);
    await client.request('Runtime.runIfWaitingForDebugger').catch(() => undefined);
    const input = await readInspectorInput(client, fixture, mounted, serial, directory);
    const capturedAt = Date.now();
    const inspectPoint = (point) => {
      assert(Date.now() - capturedAt < 60000, 'The captured frame expired.');
      return inspectPixelPoint(client, fixture, mounted, input, point);
    };
    const selected = await inspectPoint(input.pointPx);
    await assert.rejects(
      invokeProbe(client, 'another-runtime', 'measure'),
      /paired fixture runtime/,
    );
    await assert.rejects(inspectPoint({ x: -1, y: -1 }), /outside/);
    const stale = {
      ...input,
      geometry: {
        ...input.geometry,
        root: { ...input.geometry.root, width: input.geometry.root.width + 1 },
      },
    };
    await assert.rejects(
      inspectPixelPoint(client, fixture, mounted, stale, input.pointPx),
      /stale/,
    );
    const preview =
      process.env.BKB_INSPECTOR_PREVIEW === '1'
        ? await probePreview(fixture, serial, directory, input.pointPx, inspectPoint)
        : undefined;
    const evidence = {
      ...input,
      ...selected,
      preview,
      guards: { runtimeNonce: 'observed', outsidePoint: 'observed', staleGeometry: 'observed' },
    };
    await writeFile(join(directory, 'inspector.json'), JSON.stringify(evidence, null, 2));
    return evidence;
  } catch (error) {
    await recordInspectorFailure(client, serial, directory).catch(() => undefined);
    throw error;
  } finally {
    await client
      .request('Runtime.releaseObjectGroup', { objectGroup: 'bkb-inspector-probe' })
      .catch(() => undefined);
    client.close();
  }
}
