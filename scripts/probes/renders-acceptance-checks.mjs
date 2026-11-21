import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { waitFor } from './process.mjs';
import { verifyRenderCases } from './renders-acceptance-values.mjs';
import { verifyRenderGeometry } from './renders-acceptance-geometry.mjs';
import { verifyRenderLifecycle } from './renders-acceptance-lifecycle.mjs';
export async function verifyRenderAcceptance(options) {
  const { agent, serial, directory } = options;
  const context = { ...options, steps: [], step: undefined };
  context.step = (operation) => step(context, operation);
  await agent.prepare(context.session, serial);
  await agent.start();
  const tracking = await agent.snapshot();
  context.session = tracking.renders.find(
    (session) => session.targetId === context.session.targetId,
  );
  assert.equal(context.session.state.status, 'tracking');
  const values = await verifyRenderCases(context);
  const geometry = await verifyRenderGeometry(context);
  const lifecycle = await verifyRenderLifecycle(context);
  await writeFile(join(directory, 'steps.json'), JSON.stringify(context.steps, null, 2));
  await agent.capture('desktop-final.png');
  return {
    values,
    geometry,
    lifecycle,
    device: 'android:' + serial,
    react: tracking.events.find(
      (event) =>
        event.name === 'BKB renders ready' &&
        event.runtimeInstanceId === options.session.runtimeInstanceId,
    )?.payload.react,
    desktopNative: true,
  };
}
async function step(context, operation) {
  const before = await context.agent.snapshot(),
    id = context.setCommand(operation);
  const state = await waitFor(
    () => context.agent.snapshot(),
    (snapshot) =>
      snapshot.events.some(
        (event) =>
          event.name === 'BKB render step ' + id &&
          event.runtimeInstanceId === context.session.runtimeInstanceId,
      ),
  );
  const marker = state.events.find(
    (event) =>
      event.name === 'BKB render step ' + id &&
      event.runtimeInstanceId === context.session.runtimeInstanceId,
  );
  const events = state.events
    .filter(
      (event) =>
        event.channel === 'bkb.renders' &&
        event.runtimeInstanceId === context.session.runtimeInstanceId &&
        !before.events.some((previous) => previous.eventId === event.eventId),
    )
    .map((event) => event.payload);
  const result = { operation, payload: marker.payload, events };
  context.steps.push(result);
  await writeFile(join(context.directory, 'steps.json'), JSON.stringify(context.steps, null, 2));
  return result;
}
