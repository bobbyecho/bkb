import {Dimensions, PixelRatio} from 'react-native';

function summarizeSelection(selection) {
  return {
    frame: selection.frame,
    source: selection.source,
    developmentSource: selection.props.__bkbSource,
    componentStack: selection.componentStack,
    selectedIndex: selection.selectedIndex,
    hierarchy: selection.hierarchy.slice(0, 40).map(entry => {
      const details = entry.getInspectorData(() => undefined);
      return {
        name: entry.name,
        source: details.source,
        developmentSource: details.props.__bkbSource,
        testID: details.props.testID,
      };
    }),
  };
}

export function installInspectorProbe(rootRef, enabled) {
  if (!__DEV__ || !enabled) return {nonce: null, dispose: () => {}};
  const nonce = String(Date.now()) + '-' + String(Math.random());
  const probe = {nonce, reply: null};
  const measure = requestId => {
    rootRef.current.measure((x, y, width, height, pageX, pageY) => {
      if (global.__BKB_INSPECT_PROBE__ !== probe) return;
      probe.reply = {
        requestId,
        nonce,
        result: {
          root: {x, y, width, height, pageX, pageY},
          pixelRatio: PixelRatio.get(),
          window: Dimensions.get('window'),
          screen: Dimensions.get('screen'),
        },
      };
    });
  };
  const inspect = (requestId, x, y) => {
    const renderers = global.__REACT_DEVTOOLS_GLOBAL_HOOK__.renderers;
    const candidates = Array.from(renderers.values()).filter(
      renderer =>
        typeof renderer.rendererConfig?.getInspectorDataForViewAtPoint ===
        'function',
    );
    if (candidates.length !== 1)
      throw new Error('Expected one inspector renderer.');
    probe.trace = {stage: 'calling', keys: Object.keys(rootRef.current)};
    candidates[0].rendererConfig.getInspectorDataForViewAtPoint(
      rootRef.current,
      x,
      y,
      selection => {
        probe.trace.stage = 'callback';
        if (global.__BKB_INSPECT_PROBE__ !== probe) return;
        try {
          probe.reply = {
            requestId,
            nonce,
            result: summarizeSelection(selection),
          };
        } catch (error) {
          probe.reply = {requestId, nonce, error: error.message};
        }
      },
    );
    probe.trace.stage = 'waiting';
  };
  probe.measure = requestId => {
    global.setTimeout(() => {
      if (global.__BKB_INSPECT_PROBE__ === probe) measure(requestId);
    }, 0);
  };
  probe.inspect = (requestId, x, y) => {
    global.setTimeout(() => {
      if (global.__BKB_INSPECT_PROBE__ === probe) inspect(requestId, x, y);
    }, 0);
  };
  global.__BKB_INSPECT_PROBE__ = probe;
  return {
    nonce,
    dispose: () => {
      if (global.__BKB_INSPECT_PROBE__ === probe)
        delete global.__BKB_INSPECT_PROBE__;
    },
  };
}
