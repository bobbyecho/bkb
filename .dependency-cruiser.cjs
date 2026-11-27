module.exports = {
  forbidden: [
    { name: 'no-cycles', severity: 'error', from: {}, to: { circular: true } },
    {
      name: 'protocol-is-independent',
      severity: 'error',
      from: { path: '^packages/protocol/' },
      to: { path: '^(apps/|packages/(agent|sdk)/)' },
    },
    {
      name: 'sdk-has-no-desktop-runtime',
      severity: 'error',
      from: { path: '^packages/sdk/' },
      to: {
        path: '^(apps/|packages/agent/)|(^|/)(electron|ws|zod)(/|$)',
        dependencyTypesNot: ['type-only'],
      },
    },
    {
      // `bkb init` runs on Node 14 as one bundled file; the agent modules it shares must not
      // pull in the protocol's zod schemas or other desktop-only dependencies.
      name: 'cli-stays-portable',
      severity: 'error',
      from: {
        path: '^packages/(cli/|agent/src/(app-id|gitignore|json-file|metro-port|pairing-file|run-engine)\\.ts)',
      },
      to: {
        path: '^(apps/|packages/protocol/src/index\\.ts$|@bkb/protocol$)|(^|/)(electron|ws|zod)(/|$)',
        dependencyTypesNot: ['type-only'],
      },
    },
    {
      name: 'renderer-is-unprivileged',
      severity: 'error',
      from: { path: '^apps/desktop/src/renderer/' },
      to: {
        path: '(^node:|^electron$|^packages/agent/|^apps/desktop/src/(main|preload)/)',
        dependencyTypesNot: ['type-only'],
      },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.node.json' },
  },
};
