export function networkProbeSource(fixture, port) {
  return `import {createLogger} from '@bkb/core';
import {installNetworkCapture, installAndroidNetworkCapture, createNetworkReporter, javascriptCoverage} from '@bkb/core/network';
import {NativeModules, DeviceEventEmitter} from 'react-native';
import configuration from './bkb.config.json';
const logger = createLogger({...configuration, app: {...configuration.app, id: configuration.app.id + '.network'}});
const endpoint = 'http://127.0.0.1:${port}';
const events = [];
const reporter = createNetworkReporter(logger);
const nativeMode = ${process.env.BKB_NETWORK_MODE === 'android'};
let attempts = 0;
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
  const originalFetch = global.fetch;
  const originalOpen = global.XMLHttpRequest.prototype.open;
  const onEvent = event => {
    if (event.url.indexOf(endpoint) !== 0) return;
    events.push(event);
    reporter.onEvent(event);
  };
  const capture = nativeMode ? installAndroidNetworkCapture({enabled: __DEV__, bridge: NativeModules.BKBNetwork,
    subscribe: receive => {const subscription = DeviceEventEmitter.addListener('bkbNetwork', receive); return () => subscription.remove();}, onEvent})
    : installNetworkCapture({enabled: __DEV__, onEvent});
  reporter.reportCoverage(nativeMode ? capture.coverage : javascriptCoverage(capture));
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
    capture.dispose();
    logger.log('BKB network ready ${fixture.name}', {
      coverage: capture.coverage, eventCount: events.length, fetchBody, xhrBody, reusedBody, cancelled,
      restored: global.fetch === originalFetch && global.XMLHttpRequest.prototype.open === originalOpen,
    });
  } catch (error) {
    capture.dispose();
    logger.log('BKB network ready ${fixture.name}', {error: String(error)});
  }
}
function begin() {
  if (logger.getConnectionState() === 'connected') { void run(); return; }
  if (++attempts < 200) setTimeout(begin, 100);
}
begin();
`;
}
