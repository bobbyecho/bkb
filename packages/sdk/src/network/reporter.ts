import type { Logger } from '../types';
import type { NetworkEvent } from '../../../protocol/src/network-provider';
export interface NetworkCoverage {
  mode: 'javascript' | 'android-okhttp';
  apis: Array<{ api: string; status: 'available' | 'unavailable' | 'unverified'; reason: string }>;
}
export function javascriptCoverage(
  capture: { readonly coverage: { fetch: boolean; xhr: boolean } },
  active = true,
): NetworkCoverage {
  return {
    mode: 'javascript',
    apis: [
      {
        api: 'global fetch',
        status: active && capture.coverage.fetch ? 'available' : 'unavailable',
        reason: 'Global hook; ends at headers. Stream and binary bodies are omitted.',
      },
      {
        api: 'XMLHttpRequest',
        status: active && capture.coverage.xhr ? 'available' : 'unavailable',
        reason: 'Global hook; text response preview at load, binary bodies omitted.',
      },
      ...unverifiedApis(),
    ],
  };
}
export function unverifiedApis(): NetworkCoverage['apis'] {
  return [
    'expo/fetch',
    'expo-file-system',
    'expo-image',
    'Native iOS HTTP',
    'Custom HTTP clients',
  ].map((api) => ({
    api,
    status: 'unverified',
    reason: 'Not observed by this collector; requires separate API/platform evidence.',
  }));
}
export function createNetworkReporter(logger: Logger): {
  onEvent: (event: NetworkEvent) => void;
  reportCoverage: (coverage: NetworkCoverage) => void;
} {
  const channel = logger.channel('bkb.network');
  return {
    onEvent: (event) => channel.log('event', event, { correlationId: event.requestId }),
    reportCoverage: (coverage) => channel.log('coverage', coverage),
  };
}
