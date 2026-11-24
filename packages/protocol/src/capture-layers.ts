import { PLUGIN_CAPABILITIES } from './plugin-channels';

// The groups of events the Pause button can hold back: Console and Network, and one per plugin.
export const CAPTURE_LAYERS = ['console', 'network', ...PLUGIN_CAPABILITIES] as const;
export type CaptureLayer = (typeof CAPTURE_LAYERS)[number];
