import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

// The fixtures keep an explicit-API image scenario. The probe swaps in this one, which uses
// plain `Image`, `ImageBackground` and `expo-image` JSX only: everything BKB records comes
// from `@bkbdev/core/register` and the Babel plugin, with no developer setup.
function scenarioSource(withExpo) {
  const tag = (name) => (withExpo ? name : '');
  return `import React, {useEffect, useRef, useState} from 'react';
import {Image, ImageBackground, Text, View} from 'react-native';
import {getLogger} from '@bkbdev/core';
import configuration from './bkb.config.json';
${tag("import {Image as ExpoImage} from 'expo-image';")}
const enabled = __DEV__ && configuration.enabled && Boolean(configuration.imageScenario);
const callbacks = {started: 0, succeeded: 0, failed: 0, ended: 0};
const local = require('react-native/Libraries/LogBox/UI/LogBoxImages/close.png');
function imageProps(source) {
  return {source, style: {width: 24, height: 24},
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
    // The desktop starts the Images session after the connection appears; give it time.
    timers.push(setTimeout(() => {
      for (let next = 1; next <= 9; next++) timers.push(setTimeout(() => setStage(next), (next - 1) * 1200));
      timers.push(setTimeout(() => getLogger().channel('image-fixture').log('images-scenario-complete', {callbacks, refObserved: Boolean(reference.current)}), 10000));
    }, 8000));
    return () => timers.forEach(clearTimeout);
  }, []);
  if (!enabled || !stage) return null;
  return <View accessibilityLabel="Image scenario">
    <Text>Image scenario stage {stage}</Text>
    {stage === 1 && <ImageBackground {...imageProps(local)}><Text>Local</Text></ImageBackground>}
    {(stage === 2 || stage === 3) && <Image key={stage} ref={reference} {...imageProps(uri('/remote.png?token=fixture-secret'))} />}
    {(stage === 2 || stage === 3) && React.createElement(Image, {key: 'control-' + stage, source: uri('/control.png'), style: {width: 24, height: 24}})}
    {stage === 4 && <Image {...imageProps(uri('/missing.png'))} />}
    {(stage === 5 || stage === 6) && <Image {...imageProps(uri(stage === 5 ? '/slow.png?case=switch' : '/replacement.png'))} />}
    {stage === 7 && [0, 1, 2, 3].map(index => <Image key={index} {...imageProps(uri('/list/' + index + '.png'))} />)}
    {stage === 8 && <Image {...imageProps(uri('/slow.png?case=unmount'))} />}
    {stage === 9 && <Image ref={reference} {...imageProps(local)} />}
    ${tag("{(stage === 2 || stage === 3) && React.createElement(ExpoImage, {key: 'expo-control-' + stage, source: uri('/control-expo.png'), style: {width: 24, height: 24}})}")}
    ${tag("{(stage === 2 || stage === 3) && <ExpoImage key={'expo-' + stage} {...imageProps(uri('/expo.png?token=fixture-secret'))} />}")}
  </View>;
}
`;
}

export async function prepareAutomaticImages(root) {
  const path = join(root, 'ImageScenario.js');
  const original = await readFile(path);
  const manifest = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
  const withExpo = Boolean(manifest.dependencies?.['expo-image']);
  await writeFile(path, scenarioSource(withExpo));
  return () => writeFile(path, original);
}
