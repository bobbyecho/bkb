import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect } from '@playwright/test';
import { emulator, android } from './probes/android.mjs';
import { execute } from './probes/process.mjs';
import { findLabel } from './inspector-accessibility.mjs';
import {
  configureInspectorEditor,
  captureInspectorFrame,
  clickInspectorPoint,
  readInspectorEditorCommands,
} from './inspector-editor-checks.mjs';

export async function verifyInspectorAcceptance(
  page,
  fixture,
  serial,
  directory,
  ios,
  dimensions,
  files,
  target,
) {
  const editor = await configureInspectorEditor(page, directory);
  await writeFile(join(directory, 'acceptance-source.js'), await readFile(files.sourceFile));
  await writeFile(join(directory, 'shared-source.js'), await readFile(files.sharedFile));
  const image = page.getByRole('img', { name: 'Inspection frame', exact: true });
  const context = { page, fixture, serial, directory, ios, dimensions, files, editor, image };
  await page.getByRole('button', { name: 'Inspect element', exact: true }).click();
  await selectLabel(context, 'Nested owner');
  const hierarchy = await page.locator('.inspector-hierarchy').innerText();
  assert(hierarchy.includes('NestedCard'));
  await page
    .locator('.inspector-hierarchy')
    .getByRole('button', { name: 'NestedCard', exact: true })
    .click();
  await idle(context);
  await expect(page.locator('.inspector-props')).toContainText('"collapsable": false');
  await openSource(context, files.sourceFile, 'project', '<View');
  const wrappedHierarchy = await verifyWrapped(context);
  await selectLabel(context, 'Row 0');
  await expect(page.locator('.inspector-props')).toContainText('"rowNumber": 0');
  await tapLabel(context, 'Scroll to row 30');
  await selectLabel(context, 'Row 30');
  await expect(page.locator('.inspector-props')).toContainText('"rowNumber": 30');
  await openSource(context, files.sourceFile, 'project', '<Text');
  await page.evaluate((id) => window.bkb.saveProjectEditor(id, null), editor.workspaceId);
  await selectLabel(context, 'Shared workspace');
  await openSource(context, files.sharedFile, 'global', '<Text');
  await tapLabel(context, 'Show modal');
  await rejectOldSource(context);
  await selectLabel(context, 'Modal acceptance');
  await expect(page.locator('.inspector-hierarchy')).toContainText('ModalCard');
  await openSource(context, files.sourceFile, 'global', '<Text');
  await tapLabel(context, 'Close modal');
  await rejectOldSource(context);
  await tapLabel(context, 'Suspend inspection');
  await page.getByRole('button', { name: 'Capture inspection frame', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText(
    /mounted root|inspection root|Mount the active/,
    { timeout: 15000 },
  );
  await expect(image).toHaveCount(0);
  await tapLabel(context, 'Restore inspection');
  await selectLabel(context, 'Nested acceptance');
  await page.screenshot({ path: join(directory, 'acceptance-restored.png') });
  await verifyDisconnected(context, target);
  return {
    nestedAndWrapped: true,
    wrappedAncestorReported: wrappedHierarchy.includes('NestedCard'),
    ancestorHostPropsAndSource: true,
    virtualizedRowAfterScroll: 30,
    sharedMonorepoSource: true,
    projectAndGlobalEditors: true,
    modalActiveRoot: true,
    retiredRootRejected: true,
    unavailableRootRecovered: true,
    disconnectedRuntimeRejected: true,
    calls: await readInspectorEditorCommands(editor.record),
  };
}
async function verifyWrapped(context) {
  await selectLabel(context, 'Nested acceptance');
  const hierarchy = await context.page.locator('.inspector-hierarchy').innerText();
  assert(/WrappedLeaf|AcceptanceLeaf/.test(hierarchy));
  await openSource(context, context.files.sourceFile, 'project', '<Text');
  return hierarchy;
}
async function idle({ page, image }) {
  await expect(image.locator('..')).toBeEnabled({ timeout: 15000 });
  await expect(page.getByRole('alert')).toHaveCount(0);
}
function pointFor(node, context) {
  if (context.ios)
    return { x: node.frame.x + node.frame.width / 2, y: node.frame.y + node.frame.height / 2 };
  return {
    x: (node.bounds.left + node.bounds.right) / (2 * context.dimensions.width),
    y: (node.bounds.top + node.bounds.bottom) / (2 * context.dimensions.height),
  };
}
async function observed(context, label) {
  let node;
  await expect
    .poll(
      () => {
        const tree = emulator(context.serial, ['ax']);
        node = findLabel(tree, label) ?? findLabel(tree, label.toUpperCase());
        if (!node) return false;
        const point = pointFor(node, context);
        return point.x > 0 && point.x < 1 && point.y > 0 && point.y < 1;
      },
      { timeout: 15000 },
    )
    .toBe(true);
  return node;
}
async function tapLabel(context, label) {
  const point = pointFor(await observed(context, label), context);
  emulator(context.serial, ['tap', String(point.x), String(point.y)]);
}
async function selectLabel(context, label) {
  const node = await observed(context, label);
  await captureInspectorFrame(context.page, context.image);
  await clickInspectorPoint(context.image, pointFor(node, context));
  await idle(context);
  await expect(
    context.page.getByRole('heading', { name: 'Component hierarchy', exact: true }),
  ).toBeVisible();
}
async function openSource(context, file, owner, opening) {
  const count = (await readInspectorEditorCommands(context.editor.record)).length;
  await context.page.getByRole('button', { name: 'Open in editor', exact: true }).click();
  await expect
    .poll(async () => (await readInspectorEditorCommands(context.editor.record)).length, {
      timeout: 15000,
    })
    .toBe(count + 1);
  await idle(context);
  const call = (await readInspectorEditorCommands(context.editor.record)).at(-1);
  assert.equal(call.file, file);
  assert.equal(call.owner, owner);
  const source = (await readFile(file, 'utf8')).split(/\r?\n/)[Number(call.line) - 1];
  assert(
    source?.slice(Number(call.column) - 1).startsWith(opening),
    'Editor arguments must identify the selected JSX opening.',
  );
}
async function rejectOldSource(context) {
  const before = (await readInspectorEditorCommands(context.editor.record)).length;
  await context.page.getByRole('button', { name: 'Open in editor', exact: true }).click();
  await expect(context.page.getByRole('alert')).toContainText(
    /geometry changed|Capture a new frame/,
  );
  assert.equal((await readInspectorEditorCommands(context.editor.record)).length, before);
}
async function verifyDisconnected(context, target) {
  const state = await context.page.evaluate(() => window.bkb.snapshot());
  const current = state.targets.find((entry) => entry.id === target.id);
  const scope = {
    workspaceId: current.workspaceId,
    targetId: current.id,
    runtimeInstanceId: current.runtimeInstanceId,
    deviceId: current.binding.deviceId,
    bindingId: current.binding.id,
  };
  const before = (await readInspectorEditorCommands(context.editor.record)).length;
  if (context.ios) execute('xcrun', ['simctl', 'terminate', context.serial, context.fixture.appId]);
  else android(context.serial)(['shell', 'am', 'force-stop', context.fixture.appId]);
  await expect
    .poll(
      async () =>
        (await context.page.evaluate(() => window.bkb.snapshot())).targets.find(
          (entry) => entry.id === target.id,
        )?.status,
      { timeout: 15000 },
    )
    .toBe('disconnected');
  await expect(context.image).toHaveCount(0);
  await expect(
    context.page.getByRole('button', { name: 'Open in editor', exact: true }),
  ).toHaveCount(0);
  await assert.rejects(
    context.page.evaluate((scope) => window.bkb.prepareInspection(scope), scope),
    /connected|binding/,
  );
  assert.equal((await readInspectorEditorCommands(context.editor.record)).length, before);
}
