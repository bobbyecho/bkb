export function sdkProbeSource(fixture) {
  return `import {createLogger, installConsoleCapture} from '@bkb/core';
import configuration from './bkb.config.json';
const label = ${JSON.stringify(fixture.name)};
const config = {...configuration, enabled: __DEV__ && configuration.enabled, app: {...configuration.app, name: label + ' SDK contract'}};
let getterReads = 0;
const payload = {safe: 'value', token: 'must-not-leak', unicode: '日本語 🌿'};
Object.defineProperty(payload, 'accessor', {enumerable: true, get() { getterReads++; throw new Error('getter invoked'); }});
payload.self = payload;
const disabled = createLogger({enabled: false, get connection() {throw new Error('disabled connection read');}});
disabled.log('disabled', payload);
disabled.table('disabled', [payload]);
disabled.startSpan('disabled', payload).fail(payload);
const logger = createLogger(config);
const reused = createLogger(config) === logger;
const staleChannel = logger.channel('stale');
let attempts = 0;
function begin() {
  if (logger.getConnectionState() !== 'connected') {
    if (++attempts > 200) throw new Error('SDK contract connection timed out');
    setTimeout(begin, 100);
    return;
  }
  const original = console.info;
  const capture = installConsoleCapture({enabled: __DEV__, logger});
  const sameCapture = installConsoleCapture({enabled: __DEV__, logger}) === capture;
  console.info('BKB SDK fallback ' + label, {unicode: '日本語 🌿'});
  logger.log('BKB SDK payload ' + label, payload);
  logger.table('BKB SDK table ' + label, [{id: 1, value: 'safe'}]);
  const span = logger.startSpan('BKB SDK span ' + label);
  span.end({ok: true});
  span.fail(new Error('duplicate settlement'));
  setTimeout(() => {
    logger.disconnect();
    const restoredConsole = console.info === original;
    staleChannel.log('must-not-serialize-after-disconnect', payload);
    const next = createLogger(config);
    logger.disconnect();
    const staleDisconnectSafe = createLogger(config) === next;
    next.log('BKB SDK ready ' + label, {reused, sameCapture, restoredConsole, staleDisconnectSafe, getterReads, disabled: disabled.getConnectionState(), development: __DEV__});
    ${process.env.BKB_SOURCE_PROBE === '1' ? "next.log('BKB source ' + label, {stack: new Error('BKB source location').stack});" : ''}
    setInterval(() => console.info('BKB SDK CDP ' + label), 1000);
  }, 1000);
}
begin();
`;
}
