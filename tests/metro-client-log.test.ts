import { expect, it } from 'vitest';
import { isForwardedClientLog } from '../packages/protocol/src/metro-client-log';

it('recognizes the lines Metro prints for the app console', () => {
  expect(isForwardedClientLog(' LOG  Running "App" with {"rootTag":1}')).toBe(true);
  expect(isForwardedClientLog(' INFO  BKB fixture mounted')).toBe(true);
  expect(isForwardedClientLog('ERROR  Invariant Violation')).toBe(true);
  const colored = '\u001b[33m WARN \u001b[0m  Deep imports are deprecated';
  expect(isForwardedClientLog(colored)).toBe(true);
});

it('does not treat Metro and CLI notices as client logs', () => {
  expect(isForwardedClientLog('Android Bundled 2145ms index.js (731 modules)')).toBe(false);
  expect(isForwardedClientLog('WARN The package /app/node_modules/x attempted to import')).toBe(
    false,
  );
  expect(isForwardedClientLog('Starting Metro Bundler')).toBe(false);
  expect(isForwardedClientLog('info Writing bundle output to: x')).toBe(false);
});
