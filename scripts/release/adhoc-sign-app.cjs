'use strict';
// electron-builder `afterSign` hook for a build with no Developer ID certificate. Without it the
// app keeps the signature Electron shipped with, which no longer matches the app once its
// Info.plist and resources change: macOS then calls a downloaded copy "damaged" and offers only
// the Trash. An ad-hoc signature (identity "-") seals the whole bundle, so the first open gets
// the ordinary "cannot verify" question and Open Anyway.
const { execFileSync } = require('node:child_process');
const { join } = require('node:path');

module.exports = async function adhocSignApp(context) {
  if (context.electronPlatformName !== 'darwin') return;
  const app = join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`);
  const helper = join(app, 'Contents/Resources/app/darwin-process');
  console.log(`  • ad-hoc signing ${app}`);
  execFileSync('codesign', ['--force', '--sign', '-', helper], { stdio: 'inherit' });
  execFileSync('codesign', ['--force', '--deep', '--sign', '-', app], { stdio: 'inherit' });
};
