import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/node_modules/**',
      '.codex/**',
      '.bkb-local/**',
      '**/.expo/**',
      'fixtures/**/android/**',
      'fixtures/**/ios/**',
      'fixtures/**/__tests__/**',
    ],
  },
  js.configs.recommended,
  {
    files: [
      'fixtures/*/*.js',
      'scripts/probes/storage-scenario.js',
      'scripts/probes/plugins-scenario.js',
      'scripts/probes/plugins-query-scenario.js',
      'scripts/probes/plugins-store-scenario.js',
      'scripts/probes/renders-*.js',
      'scripts/probes/native-phone-scenario.js',
      'scripts/probes/renders-overlay-scenario.js',
      'scripts/probes/inspector-*.js',
    ],
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: { project: false, ecmaFeatures: { jsx: true } },
      globals: {
        global: 'readonly',
        __DEV__: 'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly',
        setInterval: 'readonly',
        clearInterval: 'readonly',
        console: 'readonly',
        module: 'readonly',
        require: 'readonly',
        __dirname: 'readonly',
      },
    },
    rules: { 'no-unused-vars': ['error', { varsIgnorePattern: '^React$' }] },
  },
  {
    files: [
      'scripts/*desktop-smoke.mjs',
      'scripts/theme-desktop-checks.mjs',
      'scripts/theme-control-checks.mjs',
      'scripts/tool-toolbar-checks.mjs',
      'scripts/detail-header-checks.mjs',
      'scripts/table-row-checks.mjs',
      'scripts/metro-row-buttons-checks.mjs',
      'scripts/asset-explorer-desktop-checks.mjs',
      'scripts/element-inspector-checks.mjs',
      'scripts/inspector-editor-checks.mjs',
      'scripts/inspector-acceptance-checks.mjs',
      'scripts/probes/preview.mjs',
      'scripts/probes/renders-native-desktop.mjs',
      'scripts/probes/renders-native-source.mjs',
    ],
    languageOptions: {
      globals: { window: 'readonly', document: 'readonly', getComputedStyle: 'readonly' },
    },
  },
  {
    files: ['scripts/probes/preview/renderer.js'],
    languageOptions: { globals: { window: 'readonly', document: 'readonly' } },
  },
  {
    files: ['**/*.mjs', '**/*.cjs'],
    languageOptions: {
      globals: {
        process: 'readonly',
        console: 'readonly',
        URL: 'readonly',
        Buffer: 'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly',
        fetch: 'readonly',
        AbortSignal: 'readonly',
        AbortController: 'readonly',
        __dirname: 'readonly',
      },
    },
  },
  ...tseslint.configs.recommendedTypeChecked.map((config) => ({
    ...config,
    files: ['**/*.ts', '**/*.tsx'],
  })),
  {
    files: ['**/*.ts', '**/*.tsx'],
    languageOptions: {
      parserOptions: {
        project: [
          './tsconfig.node.json',
          './apps/desktop/tsconfig.electron.json',
          './apps/desktop/tsconfig.renderer.json',
          './packages/sdk/tsconfig.json',
          './packages/plugins/renders/tsconfig.json',
          './packages/plugins/zustand/tsconfig.json',
          './packages/plugins/react-query/tsconfig.json',
          './packages/plugins/sqlite/tsconfig.json',
          './packages/cli/tsconfig.json',
        ],
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-non-null-assertion': 'error',
      '@typescript-eslint/switch-exhaustiveness-check': 'error',
      '@typescript-eslint/ban-ts-comment': [
        'error',
        { 'ts-expect-error': 'allow-with-description' },
      ],
    },
  },
  {
    files: ['apps/desktop/src/renderer/**/*.tsx'],
    ignores: ['apps/desktop/src/renderer/ui/**'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: 'JSXOpeningElement[name.name=/^(button|input|select|label)$/]',
          message: 'Use the shared UI primitives to preserve control geometry and accessibility.',
        },
      ],
    },
  },
  {
    rules: {
      'max-lines-per-function': [
        'error',
        { max: 80, skipBlankLines: false, skipComments: false, IIFEs: true },
      ],
    },
  },
);
