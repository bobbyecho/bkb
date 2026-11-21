import type { InterfaceOrientation } from '../../protocol/src/inspector-provider';
import { nativeMethod, nativeProperty } from './inspector-values';
import { InspectorUnavailable } from './inspector-error';

export function readInspectorOrientation(
  native: unknown,
  receive: (orientation?: InterfaceOrientation) => void,
  reject: (error: Error) => void,
): void {
  try {
    const module = nativeProperty(nativeProperty(native, 'NativeModules'), 'BKBInspector');
    if (nativeProperty(nativeProperty(native, 'Platform'), 'OS') !== 'ios' || !module) {
      receive();
      return;
    }
    nativeMethod(
      module,
      'getOrientation',
    )((value: unknown) => {
      if (
        value === 'portrait' ||
        value === 'portrait-upside-down' ||
        value === 'landscape-left' ||
        value === 'landscape-right'
      )
        receive(value);
      else
        reject(
          new InspectorUnavailable(
            'Native interface orientation unavailable. Bring the app to the foreground.',
          ),
        );
    });
  } catch {
    reject(
      new InspectorUnavailable(
        'Native interface orientation unavailable. Check the optional BKBInspector pod.',
      ),
    );
  }
}
