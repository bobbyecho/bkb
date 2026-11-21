import { spawn } from 'node:child_process';

const build = spawn('pnpm', ['build'], { stdio: 'inherit' });
build.on('exit', (code) => {
  if (code !== 0) {
    process.exitCode = code ?? 1;
    return;
  }
  const app = spawn('pnpm', ['exec', 'electron', 'apps/desktop/dist/main.cjs'], {
    stdio: 'inherit',
  });
  app.on('exit', (status) => {
    process.exitCode = status ?? 1;
  });
  process.on('SIGINT', () => app.kill('SIGINT'));
});
