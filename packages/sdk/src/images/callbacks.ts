import type { ImageLoadObserver } from './observer';
import type { ImageDimensions } from '../../../protocol/src/image-provider';

function record(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
}
function dimensions(value: unknown): ImageDimensions | undefined {
  const { width, height } = record(value);
  return typeof width === 'number' &&
    typeof height === 'number' &&
    Number.isFinite(width) &&
    Number.isFinite(height) &&
    width >= 0 &&
    height >= 0
    ? { width, height }
    : undefined;
}
export function observeImageCallback(
  observer: ImageLoadObserver,
  provider: 'react-native-image' | 'expo-image',
  name: string,
  event: unknown,
): void {
  const body =
    provider === 'react-native-image' ? record(record(event).nativeEvent) : record(event);
  switch (name) {
    case 'onLayout':
      observer.layout(dimensions(record(record(event).nativeEvent).layout));
      return;
    case 'onLoadStart':
      observer.start();
      return;
    case 'onLoad': {
      const source = record(body.source);
      if (!observer.matchesSource(source.uri ?? source.url)) return;
      const cacheType = body.cacheType;
      const cache =
        provider === 'expo-image' && (cacheType === 'memory' || cacheType === 'disk')
          ? cacheType
          : undefined;
      observer.succeed(dimensions(body.source), cache);
      return;
    }
    case 'onError':
      observer.fail();
      return;
    case 'onLoadEnd':
      observer.end();
      return;
    case 'onProgress':
      if (typeof body.loaded === 'number')
        observer.progress(
          body.loaded,
          typeof body.total === 'number' && body.total > 0 ? body.total : undefined,
        );
      return;
  }
}
export function safelyObserve(
  observer: ImageLoadObserver,
  provider: 'react-native-image' | 'expo-image',
  name: string,
  event: unknown,
): void {
  try {
    observeImageCallback(observer, provider, name, event);
  } catch {
    /* Never consume the application's own callback exception. */
  }
}
