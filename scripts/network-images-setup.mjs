// Temporary app module for scripts/network-images-probe.mjs. It runs inside a fixture app next to
// the SDK's own capture: a JavaScript fetch of an image, a non-image fetch, one React Native
// prefetch per image format, one size query with a request header and a read of the native coverage through the real bridge. Every
// request carries a unique query so that no image library answers from its cache.
export function networkImagesProbeSource(fixture, endpoint) {
  return `import {Image, NativeModules} from 'react-native';
import {getLogger} from '@bkbdev/core';
const endpoint = '${endpoint}';
const unique = () => '?n=' + Date.now() + Math.floor(Math.random() * 1000);
async function run() {
  const logger = getLogger();
  const result = {};
  try {
    const image = await global.fetch(endpoint + '/img/20.jpg' + unique());
    result.jsFetchImageLength = (await image.text()).length;
    const text = await global.fetch(endpoint + '/count' + unique());
    result.jsFetchText = await text.text();
    for (const ext of ['jpg', 'png', 'webp', 'gif']) {
      result['prefetch_' + ext] = await Image.prefetch(endpoint + '/img/3.' + ext + unique());
    }
    result.sizeWithHeaders = await Image.getSizeWithHeaders(
      endpoint + '/img/4.jpg' + unique(),
      {'X-Bkb-Probe': 'rn-image'},
    );
    result.coverage = await NativeModules.BKBNetwork.getCoverage();
  } catch (error) {
    result.error = String(error);
  }
  logger.log('BKB images ready ${fixture.name}', result);
}
setTimeout(() => void run(), 12000);
`;
}
