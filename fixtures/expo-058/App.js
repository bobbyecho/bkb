import ImageScenario from './ImageScenario';
import React, { useEffect, useRef, useState } from 'react';
import { Button, StyleSheet, Text, View } from 'react-native';
import { createLogger } from '@bkb/core';
import configuration from './bkb.config.json';
import InspectorTarget from './InspectorTarget';
import { installInspectorProbe } from './inspector-probe';

const logger = createLogger({ ...configuration, enabled: __DEV__ && configuration.enabled });
const fixture = 'expo-058';

function sendCustomEvent() {
  const span = logger.startSpan(fixture + '-operation');
  logger.channel('manual').log(fixture + '-button', { clicked: true });
  logger.table(fixture + '-table', [{ id: 1, message: 'Native runtime' }]);
  span.end({ completed: true });
  span.fail(new Error('Already settled'));
  console.info('BKB fixture button: ' + fixture);
}

export default function App() {
  const rootRef = useRef(null);
  const [count, setCount] = useState(0);
  useEffect(() => {
    const inspector = installInspectorProbe(rootRef, configuration.enabled);
    logger.log(fixture + '-mounted', {
      runtime: global.HermesInternal ? 'hermes' : 'jsc',
      reactNative: '0.88.1',
      symbolType: typeof Symbol,
      symbolIteratorType: typeof Symbol.iterator,
      fabric: Boolean(global.nativeFabricUIManager),
      inspectorNonce: inspector.nonce,
    });
    console.info('BKB fixture mounted: ' + fixture);
    return inspector.dispose;
  }, []);
  return (
    <View ref={rootRef} collapsable={false} style={styles.screen}>
      <View style={styles.content}>
        <Text style={styles.heading}>BKB native probe</Text>
        <Text style={styles.text}>React Native 0.88.1 / Hermes</Text>
        <Button
          title="Send custom event"
          onPress={() => {
            sendCustomEvent();
            setCount(count + 1);
          }}
        />
      </View>
      <InspectorTarget />
      <ImageScenario />
      <Text style={styles.text}>Events sent: {count}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#ffffff' },
  content: { padding: 24 },
  heading: { fontSize: 24, color: '#171717', marginBottom: 16 },
  text: { fontSize: 16, color: '#525252', marginBottom: 24 },
});
