import React from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  UIManager,
  AccessibilityInfo,
  Dimensions,
  AppState,
  DevSettings,
} from 'react-native';
import { createLogger } from '@bkbdev/core';
import { createRenderObserver, createRenderOverlay } from '@bkbdev/core/renders';
import { createRenderOverlayHost } from '@bkbdev/core/renders/react';
import { controls, metrics, CauseParent } from './BKB_ACCEPTANCE_CASES';
import configuration from './bkb.config.json';
const observer = createRenderObserver({
  enabled: __DEV__,
  includeNames: [
    'CauseParent',
    'PropLeaf',
    'HookLeaf',
    'MemoLeaf',
    'ClassLeaf',
    'ParentLeaf',
    'UnknownLeaf',
    'ContextLeaf',
    'ReferenceLeaf',
    'ExternalLeaf',
    'ListLeaf',
    'DynamicLeaf',
    'MeasuredLeaf',
    'OffscreenLeaf',
    'NonVisualLeaf',
  ],
});
const overlay = createRenderOverlay({
  enabled: __DEV__,
  observer,
  measure: (tag, receive) => UIManager.measureInWindow(tag, receive),
});
const Host = createRenderOverlayHost(View, overlay, { AccessibilityInfo, Dimensions, AppState });
const logger = createLogger({
  ...configuration,
  app: { ...configuration.app, name: 'Re-renders native acceptance' },
  renders: observer,
  reload: () => DevSettings.reload(),
});
const hook = global.__REACT_DEVTOOLS_GLOBAL_HOOK__,
  originalCommit = hook && hook.onCommitFiberRoot,
  originalUnmount = hook && hook.onCommitFiberUnmount;
const refs = {};
let endpoint = '',
  lastCommand = 0,
  frame = { boxes: [] },
  taps = 0,
  scrollEvents = 0;
export function configureEndpoint(value) {
  endpoint = value;
}
overlay.subscribe((value) => {
  frame = value;
});
function MeasuredLeaf() {
  const [value, setValue] = React.useState(0);
  controls.geometryTick = () => setValue((previous) => previous + 1);
  return (
    <View
      ref={(view) => {
        refs.leaf = view;
      }}
      collapsable={false}
      style={{ width: 220, height: 80, backgroundColor: '#cae649' }}
    >
      <TouchableOpacity
        accessibilityLabel="Native acceptance tap"
        onPress={() => {
          taps++;
          setValue((previous) => previous + 1);
        }}
      >
        <Text style={{ fontSize: 18, padding: 8, color: '#1b1813' }}>{'Measured ' + value}</Text>
      </TouchableOpacity>
    </View>
  );
}
function OffscreenLeaf() {
  const [value, setValue] = React.useState(0);
  controls.offscreen = () => setValue((previous) => previous + 1);
  return (
    <View collapsable={false} style={{ width: 220, height: 80 }}>
      <Text style={{ fontSize: 16 }}>{'Offscreen ' + value}</Text>
    </View>
  );
}
function NonVisualLeaf() {
  const [, setValue] = React.useState(0);
  controls.nonvisual = () => setValue((previous) => previous + 1);
  return null;
}
function Geometry() {
  const [offset, setOffset] = React.useState(0);
  controls.layout = () => setOffset(24);
  controls.scroll = () => refs.scroll.scrollTo({ y: 100, animated: false });
  return (
    <View style={{ marginLeft: offset }} onLayout={() => overlay.invalidate()}>
      <Text style={{ fontSize: 18 }}>Native clipping / scroll acceptance</Text>
      <View
        ref={(view) => {
          refs.clip = view;
        }}
        collapsable={false}
        style={{ width: 260, height: 160, overflow: 'hidden' }}
      >
        <ScrollView
          ref={(view) => {
            refs.scroll = view;
          }}
          style={{ width: 260, height: 160 }}
          onScroll={() => {
            scrollEvents++;
            overlay.invalidate();
          }}
          scrollEventThrottle={16}
        >
          <View style={{ height: 120 }} />
          <MeasuredLeaf />
          <View style={{ height: 400 }} />
          <OffscreenLeaf />
        </ScrollView>
      </View>
      <NonVisualLeaf />
    </View>
  );
}
function nativeRect(view) {
  return new Promise((resolve) => {
    if (!view) {
      resolve(null);
      return;
    }
    const timer = setTimeout(() => resolve(null), 150);
    view.measureInWindow((x, y, width, height) => {
      clearTimeout(timer);
      resolve({ x, y, width, height });
    });
  });
}
async function report(id) {
  const root = await nativeRect(refs.root),
    leaf = await nativeRect(refs.leaf),
    clip = await nativeRect(refs.clip);
  logger.log('BKB render step ' + id, {
    boxes: frame.boxes,
    taps,
    scrollEvents,
    metrics: {
      invocations: { ...metrics.invocations },
      identities: { ...metrics.identities },
      externalMode: metrics.externalMode,
    },
    overlay: overlay.state(),
    window: Dimensions.get('window'),
    rects: { root, leaf, clip },
    restoredHooks:
      hook.onCommitFiberRoot === originalCommit && hook.onCommitFiberUnmount === originalUnmount,
  });
}
async function poll() {
  try {
    const command = await (await global.fetch(endpoint + '/command')).json();
    if (!command || command.id === lastCommand || !controls[command.operation]) return;
    lastCommand = command.id;
    controls[command.operation]();
    setTimeout(() => {
      void report(command.id);
    }, 280);
  } catch (error) {
    logger.log('BKB render driver error', { message: String(error) });
  }
}
export function ProbeParent() {
  const [geometry, setGeometry] = React.useState(false);
  controls.geometry = () => setGeometry(true);
  controls.inspect = () => undefined;
  controls.dispose = () => {
    overlay.dispose();
    observer.dispose();
  };
  React.useEffect(() => {
    const timer = setInterval(() => {
      void poll();
    }, 120);
    logger.log('BKB renders ready', { react: React.version });
    return () => clearInterval(timer);
  }, []);
  return (
    <View
      ref={(view) => {
        refs.root = view;
      }}
      collapsable={false}
      style={{ flex: 1, paddingTop: 60, paddingLeft: 24, backgroundColor: '#f5f0e7' }}
      onLayout={() => overlay.invalidate()}
    >
      {geometry ? <Geometry /> : <CauseParent />}
      <Host />
    </View>
  );
}
