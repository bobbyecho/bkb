import assert from 'node:assert/strict';
import { _electron as electron, expect } from '@playwright/test';
import electronPath from 'electron';
import { join } from 'node:path';
import { navigateTo } from '../desktop-navigation.mjs';
import { captureWindow } from '../sticker-desktop-smoke.mjs';
export async function startRenderDesktop(directory, cleanup) {
  const application = await electron.launch({
    executablePath: electronPath,
    args: ['apps/desktop/dist/main.cjs'],
    env: { ...process.env, BKB_DATA_DIR: directory },
  });
  cleanup.push(() => application.close());
  const page = await application.firstWindow();
  const snapshot = () => page.evaluate(() => window.bkb.snapshot());
  return {
    page,
    application,
    snapshot,
    async request(command) {
      if (command.type === 'snapshot') return snapshot();
      if (command.type === 'add-project') {
        await application.evaluate(({ dialog }, root) => {
          dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [root] });
        }, command.root);
        return page.evaluate(() => window.bkb.addProject());
      }
      const methods = {
        renders: 'renders',
        'native-action': 'nativeAction',
        'refresh-devices': 'refreshDevices',
        refresh: 'refresh',
      };
      const method = methods[command.type];
      assert(method, 'Unsupported acceptance command ' + command.type);
      return page.evaluate(({ method, input }) => window.bkb[method](input), {
        method,
        input: command.action ?? command.request,
      });
    },
    prepare: (session, serial) => prepareNativeRuntime(page, snapshot, session, serial),
    async start() {
      await page.getByRole('button', { name: 'Start tracking', exact: true }).click();
      await expect(page.getByRole('button', { name: 'Stop tracking', exact: true })).toBeEnabled();
    },
    async highlights(mode) {
      const disclosure = page
        .locator('details')
        .filter({ has: page.getByText('On-device highlights', { exact: true }) });
      if ((await disclosure.getAttribute('open')) === null)
        await disclosure.locator('summary').click();
      await page.getByLabel('Highlight mode', { exact: true }).selectOption(mode);
      await page.getByRole('button', { name: 'Apply highlights', exact: true }).click();
      const targetId = await page.getByLabel('App / runtime', { exact: true }).inputValue();
      await expect
        .poll(
          async () =>
            (await snapshot()).renders.find((session) => session.targetId === targetId)?.state
              .overlay?.mode,
        )
        .toBe(mode);
    },
    async capture(path) {
      await captureWindow(application, page, join(directory, '..', path));
    },
  };
}

async function prepareNativeRuntime(page, snapshot, session, serial) {
  await page.getByLabel('Project', { exact: true }).selectOption(session.workspaceId);
  await page.evaluate(() => window.bkb.refreshDevices());
  await expect(
    page.getByLabel('Device', { exact: true }).locator('option[value="android:' + serial + '"]'),
  ).toHaveCount(1);
  await page.getByLabel('Device', { exact: true }).selectOption('android:' + serial);
  await page.getByLabel('App / runtime', { exact: true }).selectOption(session.targetId);
  await navigateTo(page, 'Preview');
  await page.getByRole('button', { name: 'Verify device binding', exact: true }).click();
  await expect
    .poll(
      async () =>
        (await snapshot()).targets.find((target) => target.id === session.targetId)?.binding
          ?.deviceId,
    )
    .toBe('android:' + serial);
  await navigateTo(page, 'Re-renders');
}
