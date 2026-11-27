import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@bkbdev/core/plugin': resolve('packages/sdk/src/plugin.ts'),
      react: resolve('apps/desktop/node_modules/react'),
      'react-dom': resolve('apps/desktop/node_modules/react-dom'),
    },
  },
  test: { include: ['tests/**/*.test.ts'], testTimeout: 15000, fileParallelism: false },
});
