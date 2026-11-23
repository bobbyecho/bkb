// `pnpm dev`: one build for the static parts, then hot reload while you work.
//  - renderer: the Vite dev server (React and CSS update in place);
//  - main, preload, agent and workers: esbuild watch, Electron restarts when one changes.
import { spawn, execFileSync } from 'node:child_process';
import { context } from 'esbuild';
import { createServer } from 'vite';
import { desktopEntries, desktopBuildOptions } from './desktop-entries.mjs';

const port = Number(process.env.BKB_DEV_PORT ?? 5173);
execFileSync('pnpm', ['build'], { stdio: 'inherit' });

const server = await createServer({
  configFile: 'vite.config.ts',
  server: {
    host: '127.0.0.1',
    port,
    strictPort: true,
    hmr: { protocol: 'ws', host: '127.0.0.1', port },
  },
});
await server.listen();
const devUrl = 'http://127.0.0.1:' + port;

let app;
let restarting = false;
let timer;
function launch() {
  app = spawn('pnpm', ['exec', 'electron', 'apps/desktop/dist/main.cjs'], {
    stdio: 'inherit',
    env: { ...process.env, BKB_DEV_URL: devUrl },
  });
  app.on('exit', (status) => {
    if (restarting) {
      restarting = false;
      launch();
    } else {
      shutdown(status ?? 0);
    }
  });
}
function restart() {
  clearTimeout(timer);
  timer = setTimeout(() => {
    console.log('[dev] Node-side code changed, restarting Electron');
    restarting = true;
    app.kill('SIGTERM');
  }, 300);
}

let watching = false;
const restartOnRebuild = {
  name: 'restart-electron',
  setup(build) {
    build.onEnd((result) => {
      if (watching && result.errors.length === 0) restart();
    });
  },
};
const builds = await Promise.all(
  desktopEntries.map(([entry, output]) =>
    context({
      entryPoints: [entry],
      outfile: `apps/desktop/dist/${output}`,
      ...desktopBuildOptions,
      plugins: [restartOnRebuild],
    }),
  ),
);
await Promise.all(builds.map((build) => build.watch()));
watching = true;

async function shutdown(code) {
  await Promise.all(builds.map((build) => build.dispose()));
  await server.close();
  process.exit(code);
}
process.on('SIGINT', () => {
  restarting = false;
  app?.kill('SIGINT');
});
console.log('[dev] Renderer hot reload on ' + devUrl);
launch();
