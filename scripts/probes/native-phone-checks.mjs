import assert from 'node:assert/strict';
import { launchFixture } from './android.mjs';
import { waitFor } from './process.mjs';
export async function verifyPhoneLifecycle(context) {
  const { agent, adb, serial, fixture } = context;
  const first = await ready(context),
    initial = await capture(context, first);
  await agent.request({
    type: 'refresh',
    request: {
      scope: 'runtime',
      workspaceId: context.workspaceId,
      targetId: first.id,
      runtimeInstanceId: first.runtimeInstanceId,
    },
  });
  await revoked(context, first);
  const replacement = await ready(context, first.id),
    reloaded = await capture(context, replacement);
  assert.equal(
    initial.binding.pid,
    reloaded.binding.pid,
    'JS reload must retain the native process',
  );
  await assert.rejects(action(context, first, 'start'));
  adb(['shell', 'am', 'force-stop', fixture.appId]);
  await revoked(context, replacement);
  launchFixture(serial, fixture);
  const restarted = await ready(context, replacement.id),
    nativeRestart = await capture(context, restarted);
  assert.notEqual(
    nativeRestart.binding.identity,
    reloaded.binding.identity,
    'Native restart must replace process identity',
  );
  const retained = await agent.request({ type: 'snapshot' }),
    old = retained.events.find((event) => event.eventId === initial.event.eventId);
  assert.deepEqual(old, initial.event, 'Retained origins must not follow the selected replacement');
  return {
    target: restarted,
    first: initial,
    reloaded,
    nativeRestart,
    reloadRevoked: true,
    restartRevoked: true,
    staleRuntimeRejected: true,
    retainedOriginsUnchanged: true,
  };
}
export async function verifyPhoneUsb(context, target) {
  const { adb, agent, ports } = context;
  let detached = false;
  try {
    adb(['detach']);
    detached = true;
    await revoked(context, target);
  } finally {
    if (detached) {
      adb(['attach']);
      await waitFor(
        async () => adb(['get-state']).trim(),
        (state) => state === 'device',
        15000,
      );
      for (const port of ports) adb(['reverse', 'tcp:' + port, 'tcp:' + port]);
      await agent.request({ type: 'refresh-devices' });
    }
  }
  const current = await ready(context),
    rebound = await capture(context, current);
  return { target: current, hostUsbDetachAttach: true, oldBindingRevoked: true, rebound };
}
export async function verifyPhoneStop(context, target) {
  await action(context, target, 'stop');
  const snapshot = await context.agent.request({ type: 'snapshot' });
  assert.equal(
    snapshot.nativeLogs.find((session) => session.targetId === target.id)?.status,
    'idle',
  );
  await action(context, target, 'unbind');
  const unbound = await context.agent.request({ type: 'snapshot' });
  assert(!unbound.nativeLogs.some((session) => session.targetId === target.id));
  assert(!unbound.targets.find((entry) => entry.id === target.id)?.binding);
  return { stopped: true, unbound: true };
}
async function ready({ agent, workspaceId }, previous) {
  const state = await waitFor(
    () => agent.request({ type: 'snapshot' }),
    (state) =>
      state.targets.some(
        (target) =>
          target.workspaceId === workspaceId &&
          target.source === 'sdk' &&
          target.status === 'connected' &&
          target.id !== previous,
      ),
    45000,
  );
  return state.targets.find(
    (target) =>
      target.workspaceId === workspaceId &&
      target.source === 'sdk' &&
      target.status === 'connected' &&
      target.id !== previous,
  );
}
function action(context, target, operation) {
  return context.agent.request({
    type: 'native-action',
    operation,
    workspaceId: context.workspaceId,
    targetId: target.id,
    deviceId: 'android:' + context.serial,
  });
}
async function revoked(context, target) {
  const state = await waitFor(
    () => context.agent.request({ type: 'snapshot' }),
    (state) =>
      state.nativeLogs.some(
        (session) => session.targetId === target.id && session.status === 'unavailable',
      ),
    15000,
  );
  assert(!state.targets.find((entry) => entry.id === target.id)?.binding);
}
async function capture(context, target) {
  const { agent, adb, fixture, serial, marker } = context;
  const before = await agent.request({ type: 'snapshot' }),
    seen = new Set(before.events.map((event) => event.eventId));
  await action(context, target, 'start');
  const state = await waitFor(
    () => agent.request({ type: 'snapshot' }),
    (state) =>
      state.events.some(
        (event) =>
          event.source === 'native' &&
          event.targetId === target.id &&
          String(event.payload).includes(marker) &&
          !seen.has(event.eventId),
      ),
    12000,
  );
  const event = state.events.find(
    (event) =>
      event.source === 'native' &&
      event.targetId === target.id &&
      String(event.payload).includes(marker) &&
      !seen.has(event.eventId),
  );
  const binding = state.targets.find((entry) => entry.id === target.id)?.binding;
  assert(binding);
  assert.equal(event.workspaceId, context.workspaceId);
  assert.equal(event.runtimeInstanceId, target.runtimeInstanceId);
  assert.equal(event.deviceId, 'android:' + serial);
  assert.equal(event.processId, binding.pid);
  assert.equal(binding.pid, Number(adb(['shell', 'pidof', fixture.appId]).trim()));
  assert(
    binding.identity.split(':')[1] === adb(['shell', 'run-as', fixture.appId, 'id', '-u']).trim(),
  );
  assert.equal(event.channel, 'ReactNativeJS');
  assert(!state.events.some((entry) => String(entry.payload).includes('BKB_BINDING_V1:')));
  return { event, binding, origin: 'PID-scoped Android Logcat, ReactNativeJS native JS relay' };
}
