import React from 'react';
import { AppRegistry, DevSettings, Text, View } from 'react-native';
import { createLogger } from '@bkbdev/core';
import configuration from './bkb.config.json';
const logger = createLogger({
  ...configuration,
  enabled: __DEV__,
  reload: () => DevSettings.reload(),
});
function PhoneCheck() {
  React.useEffect(() => {
    logger.log('Physical phone ready');
    const timer = setInterval(() => {
      if (typeof global.nativeLoggingHook === 'function')
        global.nativeLoggingHook('BKB_PHONE_MARKER', 1);
    }, 500);
    return () => clearInterval(timer);
  }, []);
  return (
    <View style={{ flex: 1, padding: 32, backgroundColor: '#f5f0e7' }}>
      <Text style={{ fontSize: 18, color: '#1b1813' }}>BKB physical native log check</Text>
    </View>
  );
}
AppRegistry.registerComponent('BKB_PHONE_APP_NAME', () => PhoneCheck);
