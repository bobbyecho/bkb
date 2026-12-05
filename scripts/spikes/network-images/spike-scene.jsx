// THROWAWAY SPIKE (BKB-224). One root component for the RN 0.70 and Expo fixtures. A temporary
// index.js (see docs/NETWORK-IMAGES-SPIKE.md) registers it. It reads the scenario from the
// spike image server, loads images through RN's <Image> (Fresco) and, when expo-image is
// installed, through it (Glide), and logs timings under the SPIKE tag.
import React, { useEffect, useRef, useState } from 'react';
import { FlatList, Image, NativeModules, Text, View } from 'react-native';

const BASE = 'http://127.0.0.1:8099';
const EXTS = ['jpg', 'webp', 'png', 'gif'];
// The Expo entry sets global.SPIKE_EXPO_IMAGE = require('expo-image').Image (an optional
// require inside this file breaks Metro's dependency map on RN 0.70).
const ExpoImage = global.SPIKE_EXPO_IMAGE || null;

const counts = { loaded: 0, failed: 0 };
const run = Date.now();
function uri(n) {
  return BASE + '/img/' + n + '.' + EXTS[n % EXTS.length] + '?n=' + run + '-' + n;
}

function Row({ n, onDone }) {
  const Component = ExpoImage && n % 2 ? ExpoImage : Image;
  const source = { uri: uri(n) };
  return (
    <Component
      source={source}
      style={{ width: 160, height: 120, margin: 4 }}
      onLoad={() => onDone(true)}
      onError={() => onDone(false)}
    />
  );
}

export default function SpikeScene() {
  const [options, setOptions] = useState(null);
  const list = useRef(null);
  useEffect(() => {
    fetch(BASE + '/scenario')
      .then((r) => r.text())
      .then((text) => {
        const parts = text.split(',');
        const opts = {
          mode: parts[0],
          tap: !parts.includes('tap=off'),
          log: !parts.includes('log=off'),
          count: 150,
        };
        const native = NativeModules.BKBNetwork;
        if (native && native.start) native.start();
        if (native && native.spikeConfigure) native.spikeConfigure(opts.tap, opts.log);
        if (native && opts.mode === 'bench')
          native.spikeBench().then((r) => console.log('SPIKE bench ' + r));
        console.log('SPIKE scenario ' + text + ' native=' + Boolean(native));
        setOptions(opts);
      })
      .catch((error) => console.log('SPIKE scenario failed ' + error));
  }, []);
  useEffect(() => {
    if (!options || options.mode !== 'feed') return undefined;
    const started = Date.now();
    const rowHeight = 128;
    const end = (options.count / 2) * rowHeight;
    let offset = 0;
    let finishing = false;
    const timer = setInterval(() => {
      offset += 240;
      list.current && list.current.scrollToOffset({ offset, animated: false });
      if (offset > end && !finishing) {
        // Scrolled to the end of the feed: give the last loads a few seconds, then report.
        finishing = true;
        setTimeout(() => {
          clearInterval(timer);
          console.log(
            'SPIKE feed done loaded=' +
              counts.loaded +
              ' failed=' +
              counts.failed +
              ' ms=' +
              (Date.now() - started),
          );
        }, 6000);
      }
    }, 60);
    return () => clearInterval(timer);
  }, [options]);
  if (!options) return <Text>SPIKE waiting for scenario</Text>;
  const count = options.mode === 'feed' ? options.count : 4;
  const data = Array.from({ length: count }, (_, n) => n);
  return (
    <View style={{ flex: 1, paddingTop: 40 }}>
      <Text>
        SPIKE {options.mode} tap={String(options.tap)} {counts.loaded}/{count}
      </Text>
      <FlatList
        ref={list}
        data={data}
        numColumns={2}
        initialNumToRender={12}
        windowSize={21}
        keyExtractor={(n) => String(n)}
        renderItem={({ item }) => (
          <Row
            n={item}
            onDone={(ok) => {
              counts[ok ? 'loaded' : 'failed'] += 1;
            }}
          />
        )}
      />
    </View>
  );
}
