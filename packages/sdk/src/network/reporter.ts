import type { Logger } from '../types';
import { loggerInternals } from '../logger-internals';
import { prepareNetworkEvent } from './full-bodies';
import type { ImageLoad, NetworkEvent } from '../../../protocol/src/network-provider';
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
  onImageLoad: (load: ImageLoad) => void;
  reportCoverage: (coverage: NetworkCoverage) => void;
} {
  const channel = logger.channel('bkb.network');
  const internals = loggerInternals(logger);
  // Body ids already handed to the transport; the start and end events can both name one.
  const sentBodies: string[] = [];
  const onEvent = (event: NetworkEvent): void => {
    if (!internals) {
      channel.log('event', event, { correlationId: event.requestId });
      return;
    }
    const prepared = prepareNetworkEvent(event);
    internals.logPayload('bkb.network', 'event', prepared.payload, event.requestId);
    for (const body of prepared.bodies) {
      if (sentBodies.indexOf(body.bodyId) >= 0) continue;
      sentBodies.push(body.bodyId);
      if (sentBodies.length > 256) sentBodies.shift();
      internals.sendBody(body.bodyId, body.text);
    }
  };
  return {
    onEvent,
    onImageLoad: (load) => channel.log('image-load', load),
    reportCoverage: (coverage) => channel.log('coverage', coverage),
  };
}
