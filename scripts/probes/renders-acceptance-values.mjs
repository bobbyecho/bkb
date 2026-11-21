import assert from 'node:assert/strict';
import { expect } from '@playwright/test';
import { verifyNativeRenderSource } from './renders-native-source.mjs';
function commits(step, name) {
  return step.events.filter(
    (event) => event.kind === 'renders.committed' && event.displayName === name,
  );
}
function changed(event, category, before, after) {
  return event?.changes.some(
    (change) =>
      change.category === category && change.before.text === before && change.after.text === after,
  );
}
export async function verifyRenderCases({ step, agent, directory }) {
  const initial = await step('inspect'),
    prop = await step('prop');
  assert(
    changed(commits(prop, 'PropLeaf')[0], 'props', '0', '1'),
    'Native props must preserve before/after',
  );
  assert.equal(commits(prop, 'MemoLeaf').length, 0);
  assert.equal(commits(prop, 'ClassLeaf').length, 0);
  assert.equal(
    initial.payload.metrics.invocations.MemoLeaf,
    prop.payload.metrics.invocations.MemoLeaf,
  );
  assert.equal(
    initial.payload.metrics.invocations.ClassLeaf,
    prop.payload.metrics.invocations.ClassLeaf,
  );
  assert(
    commits(prop, 'ParentLeaf')[0]?.causes.some(
      (cause) => cause.kind === 'parent' && cause.confidence === 'possible',
    ),
  );
  assert(commits(prop, 'UnknownLeaf')[0]?.causes.some((cause) => cause.kind === 'unknown'));
  const hook = await step('hook'),
    batch = await step('batch');
  assert.equal(commits(hook, 'HookLeaf').length, 1);
  assert(changed(commits(hook, 'HookLeaf')[0], 'hooks', '0', '1'));
  assert.equal(commits(batch, 'HookLeaf').length, 1);
  assert(changed(commits(batch, 'HookLeaf')[0], 'hooks', '1', '3'));
  assert.equal(commits(batch, 'HookLeaf')[0].renderCount, 2);
  const invocations =
    hook.payload.metrics.invocations.HookLeaf - prop.payload.metrics.invocations.HookLeaf;
  assert(
    invocations === 1 || invocations === 2,
    'Strict Mode invocations must not inflate committed count',
  );
  const classStep = await step('class');
  assert(changed(commits(classStep, 'ClassLeaf')[0], 'state', '0', '1'));
  const reference = await step('reference');
  assert(
    commits(reference, 'ReferenceLeaf')[0]?.changes.some(
      (change) => change.comparison === 'reference-only',
    ),
  );
  const context = await step('context');
  assert(
    commits(context, 'ContextLeaf')[0]?.causes.some(
      (cause) =>
        cause.kind ===
        (initial.payload.metrics.externalMode === 'state-subscription' ? 'unknown' : 'context'),
    ),
  );
  const external = await step('external');
  assert.equal(commits(external, 'ExternalLeaf').length, 1);
  assert(changed(commits(external, 'ExternalLeaf')[0], 'hooks', '0', '1'));
  const mounted = await step('mount'),
    dynamic = await step('dynamic'),
    unmounted = await step('unmount');
  assert.equal(commits(mounted, 'DynamicLeaf')[0]?.mountCount, 1);
  assert.equal(commits(mounted, 'DynamicLeaf')[0]?.renderCount, 0);
  assert.equal(commits(dynamic, 'DynamicLeaf')[0]?.renderCount, 1);
  assert(
    unmounted.events.some(
      (event) =>
        event.kind === 'renders.unmounted' &&
        event.instanceId === commits(mounted, 'DynamicLeaf')[0].instanceId,
    ),
  );
  await verifyList(step);
  const source = await verifyRankedDetails(agent, directory);
  return { ...caseCoverage(invocations, initial.payload.metrics.externalMode), source };
}
async function verifyRankedDetails(agent, directory) {
  const table = agent.page.getByRole('table', { name: 'Component re-renders' });
  await expect(table).toContainText('HookLeaf');
  const counts = await table
    .locator('tbody tr')
    .evaluateAll((rows) =>
      rows.filter((row) => row.cells.length === 4).map((row) => Number(row.cells[1].textContent)),
    );
  assert(counts.every((count, index) => index === 0 || counts[index - 1] >= count));
  await table.getByRole('button', { name: /HookLeaf/ }).click();
  const details = agent.page.getByRole('region', { name: 'Re-renders details', exact: true });
  await expect(details).toContainText('2 re-renders');
  const changes = details.getByRole('table', { name: 'Component value changes' });
  await expect(changes).toContainText('1');
  await expect(changes).toContainText('3');
  const source = await verifyNativeRenderSource(agent, directory);
  await agent.capture('desktop-native-values.png');
  await agent.page.getByRole('button', { name: 'Close details', exact: true }).click();
  return source;
}

async function verifyList(step) {
  const list = await step('listUpdate'),
    reordered = await step('listReorder');
  assert.equal(commits(list, 'ListLeaf').length, 2);
  assert.equal(commits(reordered, 'ListLeaf').length, 0);
  assert.deepEqual(list.payload.metrics.identities, reordered.payload.metrics.identities);
  const removed = await step('listRemove'),
    added = await step('listAdd');
  const removedId = removed.events.find((event) => event.kind === 'renders.unmounted')?.instanceId;
  assert(list.events.some((event) => event.instanceId === removedId));
  const newRow = commits(added, 'ListLeaf')[0];
  assert.equal(newRow?.phase, 'mount');
  assert.equal(newRow.mountCount, 1);
  assert.equal(newRow.renderCount, 0);
  assert.notEqual(newRow.instanceId, removedId);
  assert.equal(added.payload.metrics.identities.a, list.payload.metrics.identities.a);
  assert.notEqual(added.payload.metrics.identities.b, list.payload.metrics.identities.b);
}

function caseCoverage(invocations, externalMode) {
  return {
    prop: true,
    classState: true,
    hooks: true,
    parentPossible: true,
    opaqueUnknown: true,
    memoAndPureBailouts: true,
    batchOneCommit: true,
    strictInvocationDelta: invocations,
    externalStore: externalMode,
    listIdentityAndRemount: true,
    context: externalMode === 'state-subscription' ? 'unknown' : 'observed',
    mountsSeparate: true,
    descendingCounts: true,
  };
}
