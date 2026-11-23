import { checkBundle } from './check-bundle.mjs';
import { buildDarwinProcess } from './build-darwin-process.mjs';
import { build } from 'esbuild';
import { build as buildRenderer } from 'vite';
import { mkdir, cp } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';

await mkdir('apps/desktop/dist', { recursive: true });
buildDarwinProcess('apps/desktop/dist');
await cp('packages/protocol/src/metro-events.json', 'packages/sdk/metro-events.json');
await cp('assets/brand/app-icon-1024.png', 'apps/desktop/dist/app-icon.png');
await cp('apps/desktop/src/main/protos', 'apps/desktop/dist/protos', { recursive: true });
await cp('assets/third-party/scrcpy', 'apps/desktop/dist/scrcpy', { recursive: true });
const desktopEntries = [
  ['apps/desktop/src/main/index.ts', 'main.cjs'],
  ['apps/desktop/src/preload/index.ts', 'preload.cjs'],
  ['packages/agent/src/index.ts', 'agent.cjs'],
  ['packages/agent/src/assets/worker.ts', 'assets-analyze.cjs'],
  ['packages/agent/src/assets/tools.ts', 'assets-tools.cjs'],
  ['packages/agent/src/collector-tools.ts', 'collector-tools.cjs'],
  ['packages/agent/src/metro-endpoint.ts', 'metro-endpoint.cjs'],
  ['scripts/probes/inspector-tools.mjs', 'inspector-tools.cjs'],
  ['scripts/log-source-tools.mjs', 'log-source-tools.cjs'],
  ['scripts/preview-tools.mjs', 'preview-tools.cjs'],
];
await Promise.all(
  desktopEntries.map(([entry, output]) =>
    build({
      entryPoints: [entry],
      outfile: `apps/desktop/dist/${output}`,
      bundle: true,
      platform: 'node',
      format: 'cjs',
      target: 'node22',
      external: ['electron'],
      sourcemap: true,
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
      'renders-react': 'packages/sdk/src/renders/react.ts',
      assets: 'packages/sdk/src/assets.ts',
      storage: 'packages/sdk/src/storage/index.ts',
      images: 'packages/sdk/src/images/index.ts',
      'images-react': 'packages/sdk/src/images/react.ts',
      'images-automatic': 'packages/sdk/src/images/automatic.ts',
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
    // The plugin loads the installed @bkb/core at run time.
    external: ['react', 'react-native', '@bkb/core', '@bkb/core/*'],
    bundle: true,
    platform: 'neutral',
    format,
    target: 'es2015',
    sourcemap: true,
  });
}
execFileSync('pnpm', ['exec', 'tsc', '-p', 'packages/sdk/tsconfig.build.json'], {
  stdio: 'inherit',
});
await cp('assets/fonts', 'apps/desktop/dist/licenses/fonts', { recursive: true });
await buildRenderer();
await checkBundle('apps/desktop/dist');
