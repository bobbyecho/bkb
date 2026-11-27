// The setup text the device panel copies when an app has no BKB element inspector.
export const INSPECTOR_SETUP = `// 1. babel.config.js: add the plugin.
plugins: ['@bkbdev/core/babel'],

// 2. index.js: make this the first import.
import '@bkbdev/core/register';

// 3. Restart Metro with --reset-cache, then reload the app.
`;
