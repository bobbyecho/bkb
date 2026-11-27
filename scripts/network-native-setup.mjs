export function networkProbeSource(fixture, port) {
  return `import {getLogger} from '@bkbdev/core';
const endpoint = 'http://127.0.0.1:${port}';
function xhrRequest(xhr, path, cancel) {
  return new Promise((resolve, reject) => {
    xhr.onload = () => resolve(xhr.responseText);
    xhr.onerror = () => reject(new Error('XHR failed'));
    xhr.onabort = () => resolve('aborted');
    xhr.open('GET', endpoint + path);
    xhr.send();
    if (cancel) setTimeout(() => xhr.abort(), 250);
  });
}
async function run() {
  const logger = getLogger();
  try {
    const response = await global.fetch(endpoint + '/fetch?secret=hidden');
    const fetchBody = await response.text();
    console.info('BKB network fetch complete');
    const xhr = new global.XMLHttpRequest();
    const xhrBody = await xhrRequest(xhr, '/xhr', false);
    console.info('BKB network XHR complete');
    xhr.abort();
    const reusedBody = await xhrRequest(xhr, '/reuse', false);
    console.info('BKB network reuse complete');
    const cancelled = await xhrRequest(new global.XMLHttpRequest(), '/slow', true);
    await new Promise(resolve => setTimeout(resolve, 150));
    logger.log('BKB network ready ${fixture.name}', {fetchBody, xhrBody, reusedBody, cancelled});
  } catch (error) {
    logger.log('BKB network ready ${fixture.name}', {error: String(error)});
  }
}
// The SDK's own network capture (started by @bkbdev/core/register) reports these requests.
setTimeout(() => void run(), 4000);
`;
}
