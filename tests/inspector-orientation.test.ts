import { expect, it, vi } from 'vitest';
import { readInspectorOrientation } from '../packages/sdk/src/inspector-orientation';
import { inspectorGeometrySchema } from '../packages/protocol/src/inspector';

it('reads the optional iOS module and validates its interface orientation', () => {
  const receive = vi.fn();
  const reject = vi.fn();
  const native = {
    Platform: { OS: 'ios' },
    NativeModules: {
      BKBInspector: {
        getOrientation: (callback: (value: unknown) => void) => callback('landscape-left'),
      },
    },
  };
  readInspectorOrientation(native, receive, reject);
  expect(receive).toHaveBeenCalledWith('landscape-left');
  expect(reject).not.toHaveBeenCalled();
  const geometry = {
    root: { pageX: 0, pageY: 0, width: 3, height: 2 },
    screen: { width: 3, height: 2 },
    pixelRatio: 1,
  };
  expect(
    inspectorGeometrySchema.parse({ ...geometry, interfaceOrientation: 'landscape-left' }),
  ).toMatchObject({ interfaceOrientation: 'landscape-left' });
  expect(
    inspectorGeometrySchema.safeParse({ ...geometry, interfaceOrientation: 'unknown' }).success,
  ).toBe(false);
  expect(inspectorGeometrySchema.parse(geometry)).not.toHaveProperty('interfaceOrientation');
});

it('preserves applications without the optional orientation pod and Android measurements', () => {
  const receive = vi.fn();
  const reject = vi.fn();
  readInspectorOrientation({ Platform: { OS: 'ios' } }, receive, reject);
  readInspectorOrientation({ Platform: { OS: 'android' } }, receive, reject);
  expect(receive).toHaveBeenCalledTimes(2);
  expect(reject).not.toHaveBeenCalled();
});

it('contains native lookup failures and rejects unavailable orientation', () => {
  const receive = vi.fn();
  const reject = vi.fn();
  readInspectorOrientation(
    {
      Platform: { OS: 'ios' },
      NativeModules: {
        BKBInspector: {
          getOrientation: (callback: (value: unknown) => void) => callback('unavailable'),
        },
      },
    },
    receive,
    reject,
  );
  readInspectorOrientation(
    {
      get NativeModules() {
        throw new Error('Native registry unavailable');
      },
    },
    receive,
    reject,
  );
  expect(receive).not.toHaveBeenCalled();
  expect(reject).toHaveBeenCalledTimes(2);
});
