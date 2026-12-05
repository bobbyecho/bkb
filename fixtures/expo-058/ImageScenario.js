import React, {useEffect, useState} from 'react';
import {Image, Text, View} from 'react-native';
import {Image as ExpoImage} from 'expo-image';
// Only the scenario's own endpoint comes from the file; it is off unless the file sets it.
import configuration from './bkb.config.json';

// Plain image loads for checking Network's Image rows: no BKB code is involved.
const endpoint = __DEV__ && configuration.imageScenario && configuration.imageScenario.endpoint;
const local = require('react-native/Libraries/LogBox/UI/LogBoxImages/close.png');
const size = {width: 24, height: 24};
function uri(path) {
  return {uri: endpoint + path};
}
export default function ImageScenario() {
  const [stage, setStage] = useState(0);
  useEffect(() => {
    if (!endpoint) return undefined;
    const timers = [1, 2, 3, 4].map(next => setTimeout(() => setStage(next), next * 1500));
    return () => timers.forEach(clearTimeout);
  }, []);
  if (!endpoint || !stage) return null;
  return (
    <View accessibilityLabel="Image scenario">
      <Text>Image scenario stage {stage}</Text>
      {stage === 1 && <Image source={local} style={size} />}
      {stage === 2 && <Image source={uri('/remote.png?token=fixture-secret')} style={size} />}
      {stage === 3 && <Image source={uri('/missing.png')} style={size} />}
      {stage === 4 && [0, 1, 2, 3].map(index => <Image key={index} source={uri('/list/' + index + '.png')} style={size} />)}
      {stage === 2 && <ExpoImage source={uri('/expo.png?token=fixture-secret')} style={size} />}
    </View>
  );
}
