import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { android, emulator } from './android.mjs';
import { waitFor } from './process.mjs';
export async function verifyOverlay({ agent, action, directory, serial, setCommand }) {
  async function step(operation) {
    const id = setCommand(operation);
    const state = await waitFor(
      () => agent.request({ type: 'snapshot' }),
      (state) => state.events.some((event) => event.name === 'BKB render step ' + id),
    );
    return {
      state,
      payload: state.events.find((event) => event.name === 'BKB render step ' + id).payload,
    };
  }
  const disabled = await step('update');
  assert.equal(disabled.payload.boxes.length, 0);
  const configured = await action('highlight', undefined, {
    mode: 'outline',
    holdMs: 500,
    intensity: 1,
  });
  assert(configured.renders[0].state.overlay.hostReady);
  const outlined = await step('update');
  assert(outlined.payload.boxes.length > 0, 'Native host geometry must yield a visible outline');
  await writeFile(
    join(directory, 'outline.png'),
    execFileSync('adb', ['-s', serial, 'exec-out', 'screencap', '-p']),
  );
  const tree = emulator(serial, ['ax']);
  await writeFile(join(directory, 'tree.json'), JSON.stringify(tree, null, 2));
  const button = findButton(tree);
  assert(button, 'Underlying target must remain accessible');
  const size = android(serial)(['shell', 'wm', 'size']);
  const dimensions = [...size.matchAll(/(\d+)x(\d+)/g)].at(-1);
  assert(dimensions);
  const { left, right, top, bottom } = button.bounds;
  emulator(serial, [
    'tap',
    String((left + right) / (2 * Number(dimensions[1]))),
    String((top + bottom) / (2 * Number(dimensions[2]))),
  ]);
  await waitFor(
    () => agent.request({ type: 'snapshot' }),
    (state) => state.events.some((event) => event.name === 'BKB overlay tap'),
  );
  const touched = await step('inspect');
  assert.equal(touched.payload.taps, 1);
  await step('motion');
  await action('highlight', undefined, { mode: 'flash', holdMs: 350, intensity: 0.75 });
  const flashed = await step('update');
  assert(flashed.payload.boxes.length > 0);
  const expired = await waitFor(
    async () => step('inspect'),
    (value) => value.payload.boxes.length === 0,
  );
  await step('reduced');
  await action('highlight', undefined, { mode: 'flash', holdMs: 350, intensity: 1 });
  const reduced = await step('update');
  assert.equal(reduced.payload.overlay.effectiveMode, 'outline');
  const unmounted = await step('unmount');
  // Ancestors may outline when their child unmounts, but the removed target must not survive.
  const target = reduced.state.events.find((event) => event.payload?.displayName === 'Target')
    ?.payload.instanceId;
  assert(target);
  assert(!unmounted.payload.boxes.some((box) => box.instanceId === target));
  await action('stop');
  const stopped = await step('inspect');
  assert.equal(stopped.payload.boxes.length, 0);
  assert(
    !stopped.state.events.some((event) => event.payload?.displayName === 'BKBRenderOverlayHost'),
  );
  return {
    outline: outlined.payload.boxes,
    pointerPassthrough: true,
    flashExpired: expired.payload.boxes.length === 0,
    reducedMotion: true,
    unmount: true,
    stop: true,
    screenshot: 'outline.png',
  };
}
function findButton(node) {
  if (node.clickable && JSON.stringify(node).includes('Increment overlay target')) return node;
  for (const child of node.children ?? []) {
    const found = findButton(child);
    if (found) return found;
  }
}
