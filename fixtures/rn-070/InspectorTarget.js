import React from 'react';
import {Text, View} from 'react-native';

export default function InspectorTarget() {
  return (
    <View
      collapsable={false}
      testID="bkb-inspection-target"
      style={{padding: 16}}>
      <Text
        testID="bkb-inspection-label"
        style={{fontSize: 16, color: '#171717'}}>
        Inspect this component
      </Text>
    </View>
  );
}
