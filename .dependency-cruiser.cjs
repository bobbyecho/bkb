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
