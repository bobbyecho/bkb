import { expect, it } from 'vitest';
import { outputLevel } from '../packages/agent/src/process-output';

it('keeps console.log lines Metro forwards at the log level', () => {
  expect(outputLevel(' LOG  token valid')).toBe('log');
  expect(outputLevel(' INFO  ready')).toBe('info');
  expect(outputLevel(' WARN  slow')).toBe('warn');
  expect(outputLevel(' LOG  request failed')).toBe('error');
  expect(outputLevel('Starting Metro Bundler')).toBe('info');
});
