import assert from 'node:assert/strict';
import { pressFixtureButton } from './android.mjs';
import { waitFor } from './process.mjs';
import { discoverRuntimes, probeRuntime } from './cdp.mjs';
import { reloadFixture } from './reload.mjs';
import { probeInspector } from './inspector.mjs';

async function mountedRuntime(agent, fixture, workspaceId, previousRuntime) {
  const snapshot = await waitFor(
    () => agent.request({ type: 'snapshot' }),
    (state) =>
      state.events.some(
        (event) =>
          event.workspaceId === workspaceId &&
          event.name === fixture.name + '-mounted' &&
          event.runtimeInstanceId !== previousRuntime,
      ),
  );
  const mounted = snapshot.events.findLast(
    (event) => event.workspaceId === workspaceId && event.name === fixture.name + '-mounted',
  );
  assert.equal(mounted.payload.runtime, fixture.engine);
  assert.equal(mounted.payload.reactNative, fixture.version);
  assert.equal(mounted.payload.symbolType, 'function');
  assert.equal(mounted.payload.symbolIteratorType, 'symbol');
  return mounted;
}

async function inspectAvailableRuntime(endpoint) {
  try {
    const targets = await discoverRuntimes(endpoint);
    if (targets.length !== 1)
      return {
        status: 'unbound',
        candidateCount: targets.length,
        reason: 'A unique debugger runtime is required.',
      };
    return {
      status: 'probed',
      target: targets[0].title,
      capabilities: await probeRuntime(targets[0]),
    };
  } catch (error) {
    return { status: 'unavailable', reason: error.message };
  }
}

async function verifyButtonEvents(agent, fixture, workspaceId, runtimeId, serial) {
  const input = pressFixtureButton(serial, fixture.appId);
  const snapshot = await waitFor(
    () => agent.request({ type: 'snapshot' }),
    (state) => {
      const scoped = state.events.filter(
        (event) => event.workspaceId === workspaceId && event.runtimeInstanceId === runtimeId,
      );
      return (
        scoped.some(
          (event) => event.name === fixture.name + '-button' && event.payload.clicked === true,
        ) &&
        ['log', 'table', 'span-start', 'span-end'].every((kind) =>
          scoped.some((event) => event.kind === kind),
        )
      );
    },
  );
  const events = snapshot.events.filter(
    (event) => event.workspaceId === workspaceId && event.runtimeInstanceId === runtimeId,
  );
  for (const kind of ['log', 'table', 'span-start', 'span-end'])
    assert(events.some((event) => event.kind === kind));
  assert.equal(events.filter((event) => event.kind === 'span-end').length, 1);
  return { input, events };
}

export async function runScenario(agent, fixture, workspaceId, serial, directory) {
  const endpoint = `http://127.0.0.1:${fixture.port}`;
  const first = await mountedRuntime(agent, fixture, workspaceId);
  console.log(fixture.name + ': native SDK mounted on ' + fixture.engine);
  const inspector =
    process.env.BKB_INSPECTOR_PROBE === '1'
      ? await probeInspector(fixture, first, serial, directory)
      : undefined;
  const debuggerProbe = await inspectAvailableRuntime(endpoint);
  let metroAttachment;
  try {
    await agent.request({ type: 'add-metro', projectId: workspaceId, endpoint });
    metroAttachment = { status: 'registered' };
  } catch (error) {
    metroAttachment = { status: 'unavailable', reason: error.message };
  }
  const button = await verifyButtonEvents(
    agent,
    fixture,
    workspaceId,
    first.runtimeInstanceId,
    serial,
  );
  await reloadFixture(endpoint, fixture.expo);
  const second = await mountedRuntime(agent, fixture, workspaceId, first.runtimeInstanceId);
  assert.notEqual(first.runtimeInstanceId, second.runtimeInstanceId);
  assert.equal(first.workspaceId, second.workspaceId);
  if (inspector) assert.notEqual(first.payload.inspectorNonce, second.payload.inspectorNonce);
  const snapshot = await agent.request({ type: 'snapshot' });
  assert(snapshot.events.every((event) => event.workspaceId === workspaceId));
  const consoleObserved = snapshot.events.some(
    (event) => event.source === 'runtime' && event.name.includes('BKB fixture'),
  );
  return {
    firstMount: first,
    inspector,
    secondMount: second,
    ...button,
    debuggerProbe,
    metroAttachment,
    consoleObserved,
  };
}
