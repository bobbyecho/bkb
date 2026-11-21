import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { android, emulator } from './android.mjs';
import { waitFor } from './process.mjs';
import { setMotionScale } from './renders-device-settings.mjs';
export async function verifyRenderGeometry(context) {
  const { step, agent, directory, serial, fixture } = context;
  await step('geometry');
  await agent.highlights('outline');
  const outlined = await step('geometryTick');
  assertClipped(outlined);
  await capture(serial, join(directory, 'native-clipped.png'));
  await verifyTap(context);
  const noHost = await step('nonvisual'),
    offscreen = await step('offscreen');
  assertNoBox(noHost, 'NonVisualLeaf');
  assertNoBox(offscreen, 'OffscreenLeaf');
  const beforeScroll = await step('inspect'),
    scrolled = await step('scroll');
  assert(
    scrolled.payload.scrollEvents > beforeScroll.payload.scrollEvents,
    'Native scroll must invalidate geometry',
  );
  const leafId = outlined.events.find((event) => event.displayName === 'MeasuredLeaf')?.instanceId;
  assert(!scrolled.payload.boxes.some((box) => box.instanceId === leafId));
  const afterScroll = await step('geometryTick');
  assertClipped(afterScroll);
  await capture(serial, join(directory, 'native-scrolled.png'));
  await step('layout');
  const moved = await step('geometryTick');
  assertClipped(moved);
  assert(moved.payload.rects.leaf.x > afterScroll.payload.rects.leaf.x);

  let rotation = 'fixture portrait lock';
  if (!fixture.expo) {
    emulator(serial, ['rotate', 'landscape_left']);
    const rotated = await waitFor(
      () => step('inspect'),
      (result) => result.payload.window.width > result.payload.window.height,
    );
    assert(!rotated.payload.boxes.some((box) => box.instanceId === leafId));
    const redrawn = await step('geometryTick');
    assertClipped(redrawn);
    await capture(serial, join(directory, 'native-landscape.png'));
    rotation = 'native dimensions changed; cleared and remeasured';
    emulator(serial, ['rotate', 'portrait']);
    await waitFor(
      () => step('inspect'),
      (result) => result.payload.window.height > result.payload.window.width,
    );
  }
  setMotionScale(serial, '1.0');
  await agent.highlights('flash');
  await waitFor(
    () => step('inspect'),
    (result) => result.payload.overlay.effectiveMode === 'flash',
  );
  const flashed = await step('geometryTick');
  assertClipped(flashed);
  await waitFor(
    () => step('inspect'),
    (result) => result.payload.boxes.length === 0,
  );
  setMotionScale(serial, '0.0');
  await waitFor(
    () => step('inspect'),
    (result) => result.payload.overlay.effectiveMode === 'outline',
  );
  const reduced = await step('geometryTick');
  assertClipped(reduced);
  return {
    visibleClippedBox: true,
    pointerPassthrough: true,
    offscreenTableOnly: true,
    nonVisualTableOnly: true,
    scrollInvalidation: true,
    layoutRemeasured: true,
    rotation,
    nativeReducedMotion: true,
    flashExpiry: true,
  };
}
function assertNoBox(result, name) {
  const event = result.events.find((event) => event.displayName === name);
  assert(event, name + ' must produce committed work');
  assert(
    !result.payload.boxes.some((box) => box.instanceId === event.instanceId),
    name + ' must remain table-only',
  );
}
function assertClipped(result) {
  const event = result.events.find((event) => event.displayName === 'MeasuredLeaf'),
    box = result.payload.boxes.find((box) => box.instanceId === event?.instanceId);
  assert(box, 'Expected visible native box for MeasuredLeaf');
  const { root, leaf, clip } = result.payload.rects;
  assert(root && leaf && clip, 'Independent native geometry must be present');
  const x = Math.max(root.x, leaf.x, clip.x),
    y = Math.max(root.y, leaf.y, clip.y);
  const right = Math.min(root.x + root.width, leaf.x + leaf.width, clip.x + clip.width),
    bottom = Math.min(root.y + root.height, leaf.y + leaf.height, clip.y + clip.height);
  for (const [field, value] of Object.entries({
    x: x - root.x,
    y: y - root.y,
    width: right - x,
    height: bottom - y,
  }))
    assert(
      Math.abs(box[field] - value) < 2,
      field +
        ' should match independently measured clipping: ' +
        JSON.stringify({ box, root, leaf, clip }),
    );
}
async function capture(serial, path) {
  await writeFile(path, execFileSync('adb', ['-s', serial, 'exec-out', 'screencap', '-p']));
}

async function verifyTap({ step, serial }) {
  const before = await step('inspect');
  const tree = emulator(serial, ['ax']);
  function button(node) {
    if (node.clickable && JSON.stringify(node).includes('Native acceptance tap')) return node;
    for (const child of node.children ?? []) {
      const found = button(child);
      if (found) return found;
    }
  }
  const target = button(tree);
  assert(target, 'Native target must remain accessible');
  const size = android(serial)(['shell', 'wm', 'size']),
    dimensions = [...size.matchAll(/(\d+)x(\d+)/g)].at(-1);
  assert(dimensions);
  const { left, right, top, bottom } = target.bounds;
  emulator(serial, [
    'tap',
    String((left + right) / (2 * Number(dimensions[1]))),
    String((top + bottom) / (2 * Number(dimensions[2]))),
  ]);
  await waitFor(
    () => step('inspect'),
    (result) => result.payload.taps === before.payload.taps + 1,
  );
}
