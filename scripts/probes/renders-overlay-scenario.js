import React from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  UIManager,
  AccessibilityInfo,
  Dimensions,
  AppState,
} from 'react-native';
import { createLogger } from '@bkbdev/core';
import { createRenderObserver, createRenderOverlay } from '@bkbdev/core/renders';
import { createRenderOverlayHost } from '@bkbdev/core/renders/react';
import configuration from './bkb.config.json';
const observer = createRenderObserver({ enabled: __DEV__ });
const overlay = createRenderOverlay({
  enabled: __DEV__,
  observer,
  measure: (tag, receive) => UIManager.measureInWindow(tag, receive),
});
const Host = createRenderOverlayHost(View, overlay, { AccessibilityInfo, Dimensions, AppState });
const logger = createLogger({
  ...configuration,
  app: { ...configuration.app, name: 'Render overlay acceptance' },
  renders: observer,
});
const controls = {};
let endpoint = '',
  lastCommand = 0,
  frame = { boxes: [] };
let taps = 0;
overlay.subscribe((value) => {
  frame = value;
});
export function configureEndpoint(value) {
  endpoint = value;
}
function Target() {
  const [count, setCount] = React.useState(0);
  controls.update = () => setCount((value) => value + 1);
  return (
    <View
      collapsable={false}
      style={{ width: 240, height: 120, backgroundColor: '#fff5e9', padding: 16 }}
    >
      <Text style={{ fontSize: 18, color: '#211f1a' }}>Re-render overlay</Text>
      <TouchableOpacity
        accessibilityLabel="Increment overlay target"
        onPress={() => {
          taps++;
          setCount((value) => value + 1);
          logger.log('BKB overlay tap', { taps });
        }}
        style={{ marginTop: 16, padding: 12, backgroundColor: '#d0ef72' }}
      >
        <Text style={{ fontSize: 16, color: '#211f1a' }}>{'Count ' + count}</Text>
      </TouchableOpacity>
    </View>
  );
}
async function poll() {
  try {
    const command = await (await global.fetch(endpoint + '/command')).json();
    if (!command || command.id === lastCommand || !controls[command.operation]) return;
    lastCommand = command.id;
    controls[command.operation]();
    setTimeout(
      () =>
        logger.log('BKB render step ' + command.id, {
          boxes: frame.boxes,
          taps,
          overlay: overlay.state(),
        }),
      280,
    );
  } catch (error) {
    logger.log('BKB render driver error', { message: String(error) });
  }
}
export function ProbeParent() {
  const [mounted, setMounted] = React.useState(true);
  controls.unmount = () => setMounted(false);
  controls.invalidate = () => overlay.invalidate();
  controls.reduced = () => overlay.setReducedMotion(true);
  controls.motion = () => overlay.setReducedMotion(false);
  controls.inspect = () => undefined;
  React.useEffect(() => {
    const timer = setInterval(() => {
      void poll();
    }, 120);
    logger.log('BKB renders ready', { react: React.version });
    return () => clearInterval(timer);
  }, []);
  return (
    <View
      collapsable={false}
      style={{ flex: 1, backgroundColor: '#f3f0e6', paddingTop: 96, paddingLeft: 32 }}
      onLayout={() => overlay.invalidate()}
    >
      {mounted ? <Target /> : null}
      <Host />
    </View>
  );
}
