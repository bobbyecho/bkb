import { expect, it } from 'vitest';
import { runtimeConsoleEvent } from '../packages/agent/src/runtime-console';
it('preserves JS console severity and primitive arguments and captures uncaught exceptions', () => {
  for (const [type, level] of [
    ['debug', 'debug'],
    ['warning', 'warn'],
    ['error', 'error'],
    ['assert', 'error'],
    ['log', 'log'],
    ['info', 'info'],
  ])
    expect(
      runtimeConsoleEvent({
        method: 'Runtime.consoleAPICalled',
        params: {
          type,
          args: [{ value: false }, { value: 0 }, { value: null }, { description: 'Object' }],
        },
      }),
    ).toMatchObject({ payload: [false, 0, null, 'Object'], level });
  expect(
    runtimeConsoleEvent({
      method: 'Runtime.exceptionThrown',
      params: {
        exceptionDetails: {
          text: 'Uncaught',
          exception: { description: 'Error: native runtime failure' },
        },
      },
    }),
  ).toMatchObject({ level: 'error', name: 'Error: native runtime failure' });
  expect(
    runtimeConsoleEvent({
      method: 'Runtime.consoleAPICalled',
      params: { type: 'log', args: 'invalid' },
    }),
  ).toBeUndefined();
});
