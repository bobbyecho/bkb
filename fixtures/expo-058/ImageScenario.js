import React, {useEffect, useRef, useState} from 'react';
import {Image, ImageBackground, Text, View} from 'react-native';
import {createLogger} from '@bkb/core';
import {createImageDiagnostics} from '@bkb/core/images';
import {createTrackedImage} from '@bkb/core/images/react';
import configuration from './bkb.config.json';
import {Image as ExpoImage} from 'expo-image';
const enabled = __DEV__ && configuration.enabled && Boolean(configuration.imageScenario);
const diagnostics = createImageDiagnostics({...configuration, enabled, app: {...configuration.app, name: 'expo-058 images'}}, [
  {providerId: 'react-native-image', version: '0.88.1', platform: 'android'},
  {providerId: 'expo-image', version: '58.0.18', platform: 'android'},
]);
const TrackedImage = createTrackedImage(Image, diagnostics);
const TrackedBackground = createTrackedImage(ImageBackground, diagnostics);
const TrackedExpoImage = createTrackedImage(ExpoImage, diagnostics, 'expo-image');
const logger = createLogger({...configuration, enabled: __DEV__ && configuration.enabled});
const callbacks = {started: 0, succeeded: 0, failed: 0, ended: 0};
const local = require('react-native/Libraries/LogBox/UI/LogBoxImages/close.png');
const sourceLocation = {file: 'ImageScenario.js', line: 1, column: 1};
function imageProps(source) {
  return {source, style: {width: 24, height: 24}, bkbSource: sourceLocation,
    onLoadStart: () => {callbacks.started++;}, onLoad: () => {callbacks.succeeded++;},
    onError: () => {callbacks.failed++;}, onLoadEnd: () => {callbacks.ended++;}};
}
function uri(path) {return {uri: configuration.imageScenario.endpoint + path};}
export default function ImageScenario() {
  const [stage, setStage] = useState(0);
  const reference = useRef(null);
  useEffect(() => {
    if (!enabled) return undefined;
    const timers = [];
    const wait = setInterval(() => {
      if (!diagnostics.active('react-native-image') || !diagnostics.active('expo-image')) return;
      clearInterval(wait);
      for (let next = 1; next <= 9; next++) timers.push(setTimeout(() => setStage(next), (next - 1) * 1200));
      timers.push(setTimeout(() => logger.channel('image-fixture').log('images-scenario-complete', {callbacks, refObserved: Boolean(reference.current)}), 10000));
    }, 100);
    return () => {clearInterval(wait); timers.forEach(clearTimeout);};
  }, []);
  if (!enabled || !stage) return null;
  return <View accessibilityLabel="Image scenario">
    <Text>Image scenario stage {stage}</Text>
    {stage === 1 && <TrackedBackground {...imageProps(local)}><Text>Local</Text></TrackedBackground>}
    {(stage === 2 || stage === 3) && <TrackedImage key={stage} ref={reference} {...imageProps(uri('/remote.png?token=fixture-secret'))} />}
    {(stage === 2 || stage === 3) && <Image key={'control-' + stage} source={uri('/control.png')} style={{width: 24, height: 24}} />}
    {stage === 4 && <TrackedImage {...imageProps(uri('/missing.png'))} />}
    {(stage === 5 || stage === 6) && <TrackedImage {...imageProps(uri(stage === 5 ? '/slow.png?case=switch' : '/replacement.png'))} />}
    {stage === 7 && [0, 1, 2, 3].map(index => <TrackedImage key={index} {...imageProps(uri('/list/' + index + '.png'))} />)}
    {stage === 8 && <TrackedImage {...imageProps(uri('/slow.png?case=unmount'))} />}
    {stage === 9 && <TrackedImage ref={reference} {...imageProps(local)} />}
    {(stage === 2 || stage === 3) && <ExpoImage key={'expo-control-' + stage} source={uri('/control-expo.png')} style={{width: 24, height: 24}} />}
    {(stage === 2 || stage === 3) && <TrackedExpoImage key={'expo-' + stage} {...imageProps(uri('/expo.png?token=fixture-secret'))} />}
  </View>;
}
