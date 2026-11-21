import React, { useCallback, useRef, useState, memo, forwardRef } from 'react';
import { Button, FlatList, Modal, Text, View } from 'react-native';
import { setInspectorRoot, setInspectorSuspended } from './__BKB_SETUP__';
import SharedLeaf from './__BKB_SHARED__';

const WrappedLeaf = memo(
  forwardRef(function AcceptanceLeaf({ marker }, ref) {
    return (
      <View ref={ref} collapsable={false}>
        <Text style={{ fontSize: 16 }}>Nested acceptance</Text>
        <Text>{marker}</Text>
      </View>
    );
  }),
);
WrappedLeaf.displayName = 'WrappedLeaf';
function NestedCard({ marker }) {
  return (
    <View collapsable={false}>
      <Text style={{ fontSize: 16 }}>Nested owner</Text>
      <WrappedLeaf marker={marker} />
    </View>
  );
}
function AcceptanceRow({ item }) {
  return (
    <View style={{ height: 52, justifyContent: 'center' }} collapsable={false}>
      <Text rowNumber={item.index} style={{ fontSize: 16 }}>
        {'Row ' + item.index}
      </Text>
    </View>
  );
}
function ModalCard() {
  return (
    <View collapsable={false}>
      <Text style={{ fontSize: 16 }}>Modal acceptance</Text>
    </View>
  );
}
function rowKey(item) {
  return String(item.index);
}
function rowLayout(_data, index) {
  return { length: 52, offset: index * 52, index };
}
function renderRow({ item }) {
  return <AcceptanceRow item={item} />;
}
const rows = Array.from({ length: 60 }, (_, index) => ({ index }));

export default function InspectorAcceptanceApp() {
  const main = useRef(null);
  const modal = useRef(null);
  const list = useRef(null);
  const [visible, setVisible] = useState(false);
  const [suspended, setSuspended] = useState(false);
  const attachMain = useCallback((node) => {
    main.current = node;
    if (!modal.current) setInspectorRoot(node);
  }, []);
  const attachModal = useCallback((node) => {
    modal.current = node;
    setInspectorRoot(node || main.current);
  }, []);
  const toggleInspection = () => {
    setInspectorSuspended(!suspended);
    setSuspended(!suspended);
  };
  return (
    <View
      ref={attachMain}
      collapsable={false}
      style={{ flex: 1, padding: 20, paddingTop: 60, backgroundColor: '#ffffff' }}
    >
      <NestedCard marker="nested-props" />
      <SharedLeaf React={React} Text={Text} />
      <Button
        title="Scroll to row 30"
        onPress={() => list.current.scrollToIndex({ index: 30, animated: false })}
      />
      <Button title="Show modal" onPress={() => setVisible(true)} />
      <Button
        title={suspended ? 'Restore inspection' : 'Suspend inspection'}
        onPress={toggleInspection}
      />
      <FlatList
        ref={list}
        data={rows}
        renderItem={renderRow}
        keyExtractor={rowKey}
        getItemLayout={rowLayout}
        initialNumToRender={8}
        windowSize={3}
        style={{ flex: 1 }}
      />
      <Modal visible={visible} animationType="none" onRequestClose={() => setVisible(false)}>
        <View
          ref={attachModal}
          collapsable={false}
          style={{ flex: 1, padding: 30, paddingTop: 100, backgroundColor: '#ffffff' }}
        >
          <ModalCard />
          <Button title="Close modal" onPress={() => setVisible(false)} />
        </View>
      </Modal>
    </View>
  );
}
