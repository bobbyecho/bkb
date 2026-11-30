import type { RuntimeMetadata } from './wire';

export type InspectorSupport = { supported: true } | { supported: false; reason: string };

// Inspect is supported on Hermes only. An app that does not report its engine is treated as
// unsupported, so an SDK older than this rule never starts an inspection it cannot vouch for.
export function inspectorSupport(metadata: RuntimeMetadata | undefined): InspectorSupport {
  if (!metadata?.engine)
    return {
      supported: false,
      reason: 'Update @bkbdev/core and reload the app: Inspect needs the app to report its engine.',
    };
  if (metadata.engine !== 'hermes')
    return { supported: false, reason: 'Inspect needs Hermes, and this app does not run on it.' };
  return { supported: true };
}
