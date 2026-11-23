// The Node-side bundles the desktop app loads (main, preload, agent and its workers).
export const desktopEntries = [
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

export const desktopBuildOptions = {
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  external: ['electron'],
  sourcemap: true,
};
