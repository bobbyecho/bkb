import { execFileSync } from 'node:child_process';

// Builds, then publishes @bkbdev/core, the CLI and the plugins to the local yalc store and updates
// every project that already ran `yalc add` for them. In a project: `yalc add @bkbdev/core` once.
// Flags: --no-build skips the build; names after the flags limit the packages (core, cli,
// renders, zustand, react-query, sqlite), for example `pnpm yalc:publish core zustand`.
const PACKAGES = {
  core: 'packages/sdk',
  cli: 'packages/cli',
  renders: 'packages/plugins/renders',
  zustand: 'packages/plugins/zustand',
  'react-query': 'packages/plugins/react-query',
  sqlite: 'packages/plugins/sqlite',
};

const args = process.argv.slice(2);
const names = args.filter((arg) => !arg.startsWith('--'));
const unknown = names.filter((name) => !(name in PACKAGES));
if (unknown.length) {
  console.error(
    `Unknown package: ${unknown.join(', ')}. Choose from ${Object.keys(PACKAGES).join(', ')}.`,
  );
  process.exit(2);
}

if (!args.includes('--no-build')) execFileSync('pnpm', ['build'], { stdio: 'inherit' });
// The build above already ran, so yalc skips the packages' own publish scripts.
for (const name of names.length ? names : Object.keys(PACKAGES))
  execFileSync('yalc', ['push', '--no-scripts', PACKAGES[name]], { stdio: 'inherit' });
