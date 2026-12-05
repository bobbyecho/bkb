import { checkBundle } from './check-bundle.mjs';
import { desktopEntries, desktopBuildOptions } from './desktop-entries.mjs';
import { buildDarwinProcess } from './build-darwin-process.mjs';
import { buildGradlePlugin } from './build-gradle-plugin.mjs';
import { build } from 'esbuild';
import { build as buildRenderer } from 'vite';
import { chmod, mkdir, cp, readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';

// The Android Gradle plugin jar ships in the SDK package (android/bkb-instrument.jar); it is
// built from source here and skipped when it already matches.
await buildGradlePlugin();
await mkdir('apps/desktop/dist', { recursive: true });
buildDarwinProcess('apps/desktop/dist');
await cp('packages/protocol/src/metro-events.json', 'packages/sdk/metro-events.json');
await cp('assets/brand/app-icon-1024.png', 'apps/desktop/dist/app-icon.png');
await cp('apps/desktop/src/main/protos', 'apps/desktop/dist/protos', { recursive: true });
await cp('assets/third-party/scrcpy', 'apps/desktop/dist/scrcpy', { recursive: true });
await Promise.all(
  desktopEntries.map(([entry, output]) =>
    build({
      entryPoints: [entry],
      outfile: `apps/desktop/dist/${output}`,
      ...desktopBuildOptions,
    }),
  ),
);
for (const format of ['esm', 'cjs']) {
  await build({
    entryPoints: {
      index: 'packages/sdk/src/index.ts',
      inspector: 'packages/sdk/src/inspector-native.ts',
      auto: 'packages/sdk/src/auto.ts',
      register: 'packages/sdk/src/register.ts',
      network: 'packages/sdk/src/network/index.ts',
      renders: 'packages/sdk/src/renders/index.ts',
      plugin: 'packages/sdk/src/plugin.ts',
      'renders-react': 'packages/sdk/src/renders/react.ts',
      assets: 'packages/sdk/src/assets.ts',
      storage: 'packages/sdk/src/storage/index.ts',
    },
    outdir: 'packages/sdk/dist',
    entryNames: '[name]',
    outExtension: { '.js': format === 'esm' ? '.js' : '.cjs' },
    external: ['react', 'react-native'],
    bundle: true,
    platform: 'neutral',
    format,
    target: 'es2015',
    sourcemap: true,
  });
}
for (const format of ['esm', 'cjs']) {
  await build({
    entryPoints: { index: 'packages/plugins/renders/src/index.ts' },
    outdir: 'packages/plugins/renders/dist',
    outExtension: { '.js': format === 'esm' ? '.js' : '.cjs' },
    // The plugin loads the installed @bkbdev/core at run time.
    external: ['react', 'react-native', '@bkbdev/core', '@bkbdev/core/*'],
    bundle: true,
    platform: 'neutral',
    format,
    target: 'es2015',
    sourcemap: true,
  });
}
for (const format of ['esm', 'cjs']) {
  await build({
    entryPoints: { index: 'packages/plugins/zustand/src/index.ts' },
    outdir: 'packages/plugins/zustand/dist',
    outExtension: { '.js': format === 'esm' ? '.js' : '.cjs' },
    // The plugin loads the installed @bkbdev/core at run time.
    external: ['react', 'react-native', '@bkbdev/core', '@bkbdev/core/*'],
    bundle: true,
    platform: 'neutral',
    format,
    target: 'es2015',
    sourcemap: true,
  });
}
for (const format of ['esm', 'cjs']) {
  await build({
    entryPoints: { index: 'packages/plugins/react-query/src/index.ts' },
    outdir: 'packages/plugins/react-query/dist',
    outExtension: { '.js': format === 'esm' ? '.js' : '.cjs' },
    // The plugin loads the installed @bkbdev/core at run time.
    external: ['react', 'react-native', '@bkbdev/core', '@bkbdev/core/*'],
    bundle: true,
    platform: 'neutral',
    format,
    target: 'es2015',
    sourcemap: true,
  });
}
// The command-line tool runs on Node 14 (the oldest fixture's Node), so it is one CJS file
// with its dependencies bundled in.
const cliVersion = JSON.parse(await readFile('packages/cli/package.json', 'utf8')).version;
await build({
  entryPoints: ['packages/cli/src/bin.ts'],
  outfile: 'packages/cli/dist/bkb.cjs',
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node14',
  banner: { js: '#!/usr/bin/env node' },
  define: { BKB_CLI_VERSION: JSON.stringify(cliVersion) },
});
await chmod('packages/cli/dist/bkb.cjs', 0o755);
execFileSync('pnpm', ['exec', 'tsc', '-p', 'packages/sdk/tsconfig.build.json'], {
  stdio: 'inherit',
});
await cp('assets/fonts', 'apps/desktop/dist/licenses/fonts', { recursive: true });
await buildRenderer();
await checkBundle('apps/desktop/dist');
