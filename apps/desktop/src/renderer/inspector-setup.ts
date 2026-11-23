// The setup text the device panel copies when an app has no BKB element inspector. It
// describes the SDK as it is today; the SDK simplification (BKB-120, BKB-121) replaces it.
export const INSPECTOR_SETUP = `// bkb.js: import this file before anything that creates a BKB logger.
import * as ReactNative from 'react-native';
import { startBkb } from '@bkb/core/auto';
import configuration from './bkb.local.json';

startBkb(configuration, ReactNative);

// index.js: make this the first import.
import './bkb';
`;
