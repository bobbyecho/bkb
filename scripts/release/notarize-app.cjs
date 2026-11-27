'use strict';
// electron-builder `afterSign` hook: sends the signed app to Apple's notary service and staples
// the ticket to it, before the app goes into the DMG. The credentials are a notarytool keychain
// profile (`xcrun notarytool store-credentials <name>`), named by BKB_NOTARY_PROFILE; nothing
// secret is read from the environment or the repository.
const { execFileSync } = require('node:child_process');
const { join } = require('node:path');
const { tmpdir } = require('node:os');
const { mkdtempSync, rmSync } = require('node:fs');

module.exports = async function notarizeApp(context) {
  if (context.electronPlatformName !== 'darwin') return;
  const profile = process.env.BKB_NOTARY_PROFILE;
  if (!profile) throw new Error('BKB_NOTARY_PROFILE is not set; the app would not be notarized.');
  const app = join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`);
  const folder = mkdtempSync(join(tmpdir(), 'bkb-notary-'));
  const archive = join(folder, 'app.zip');
  try {
    execFileSync('ditto', ['-c', '-k', '--keepParent', app, archive]);
    console.log(`  • notarizing ${app} (this takes a few minutes)`);
    execFileSync(
      'xcrun',
      ['notarytool', 'submit', archive, '--keychain-profile', profile, '--wait'],
      { stdio: 'inherit' },
    );
    execFileSync('xcrun', ['stapler', 'staple', app], { stdio: 'inherit' });
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
};
