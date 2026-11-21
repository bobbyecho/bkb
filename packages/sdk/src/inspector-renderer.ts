import { InspectorUnavailable } from './inspector-error';
import { nativeProperty, nativeMethod } from './inspector-values';
export function inspectNativeView(
  hook: unknown,
  native: unknown,
  root: unknown,
  x: number,
  y: number,
  receive: (selection: unknown) => void,
  failed: (error: Error) => void = () => undefined,
): void {
  const renderers = nativeProperty(hook, 'renderers');
  if (!(renderers instanceof Map)) throw new Error('React renderer hook unavailable.');
  const modern: unknown[] = [];
  const legacy: unknown[] = [];
  renderers.forEach((renderer: unknown) => {
    const configuration = nativeProperty(renderer, 'rendererConfig');
    if (typeof nativeProperty(configuration, 'getInspectorDataForViewAtPoint') === 'function')
      modern.push(configuration);
    else if (typeof nativeProperty(renderer, 'getInspectorDataForViewTag') === 'function')
      legacy.push(renderer);
  });
  if (modern.length === 1) {
    nativeMethod(modern[0], 'getInspectorDataForViewAtPoint')(root, x, y, receive);
    return;
  }
  if (modern.length || legacy.length !== 1)
    throw new Error('Expected one supported inspector renderer.');
  const handle = nativeMethod(native, 'findNodeHandle')(root);
  nativeMethod(nativeProperty(native, 'UIManager'), 'findSubviewIn')(
    handle,
    [x, y],
    (tag: number, left: number, top: number, width: number, height: number) => {
      try {
        const details = nativeMethod(legacy[0], 'getInspectorDataForViewTag')(tag);
        receive({
          hierarchy: nativeProperty(details, 'hierarchy'),
          props: nativeProperty(details, 'props'),
          source: nativeProperty(details, 'source'),
          selectedIndex: nativeProperty(details, 'selection'),
          frame: { left, top, width, height },
        });
      } catch {
        failed(
          new InspectorUnavailable(
            'The native view changed during legacy inspection. Capture again.',
          ),
        );
      }
    },
  );
}
