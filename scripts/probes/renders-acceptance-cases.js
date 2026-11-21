import React from 'react';
import { View, Text, unstable_batchedUpdates } from 'react-native';
export const controls = {};
export const metrics = {
  invocations: {},
  identities: {},
  externalMode:
    typeof React.useSyncExternalStore === 'function'
      ? 'useSyncExternalStore'
      : 'state-subscription',
};
let token = 0;
const Context = React.createContext(0);
const store = { value: 0, listeners: new Set() };
function invoked(name) {
  metrics.invocations[name] = (metrics.invocations[name] || 0) + 1;
}
function PropLeaf({ value }) {
  invoked('PropLeaf');
  return <Text style={{ fontSize: 16 }}>{'Prop ' + value}</Text>;
}
const HookLeaf = React.memo(function HookLeaf() {
  const [value, setValue] = React.useState(0);
  invoked('HookLeaf');
  controls.hook = () => setValue((previous) => previous + 1);
  controls.batch = () =>
    unstable_batchedUpdates(() => {
      setValue((previous) => previous + 1);
      setValue((previous) => previous + 1);
    });
  return <Text style={{ fontSize: 16 }}>{'Hook ' + value}</Text>;
});
const MemoLeaf = React.memo(function MemoLeaf() {
  invoked('MemoLeaf');
  return <Text style={{ fontSize: 16 }}>Memo bailout</Text>;
});
class ClassLeaf extends React.PureComponent {
  state = { value: 0 };
  render() {
    invoked('ClassLeaf');
    return <Text style={{ fontSize: 16 }}>{'Class ' + this.state.value}</Text>;
  }
}
function classRef(instance) {
  if (instance)
    controls.class = () => instance.setState((previous) => ({ value: previous.value + 1 }));
}
function ParentLeaf() {
  invoked('ParentLeaf');
  return <Text style={{ fontSize: 16 }}>Possible parent influence</Text>;
}
function UnknownLeaf() {
  React.useRef(0);
  return <Text style={{ fontSize: 16 }}>Opaque hook</Text>;
}
const ContextLeaf = React.memo(function ContextLeaf() {
  const value = React.useContext(Context);
  return <Text style={{ fontSize: 16 }}>{'Context ' + value}</Text>;
});
function ReferenceLeaf({ data }) {
  return <Text style={{ fontSize: 16 }}>{'Reference ' + data.value}</Text>;
}
function useLegacyStore() {
  const [value, setValue] = React.useState(store.value);
  React.useEffect(() => {
    const update = () => setValue(store.value);
    store.listeners.add(update);
    return () => store.listeners.delete(update);
  }, []);
  return value;
}
const subscribeStore = (listener) => {
  store.listeners.add(listener);
  return () => store.listeners.delete(listener);
};
const getSnapshot = () => store.value;
const ExternalLeaf = React.memo(function ExternalLeaf() {
  const useStore = React.useSyncExternalStore
    ? () => React.useSyncExternalStore(subscribeStore, getSnapshot)
    : useLegacyStore;
  const value = useStore();
  invoked('ExternalLeaf');
  controls.external = () => {
    store.value++;
    unstable_batchedUpdates(() => store.listeners.forEach((listener) => listener()));
  };
  return <Text style={{ fontSize: 16 }}>{'External ' + value}</Text>;
});
const ListLeaf = React.memo(function ListLeaf({ id, value }) {
  const [identity] = React.useState(() => ++token);
  metrics.identities[id] = identity;
  invoked('ListLeaf:' + id);
  return (
    <Text style={{ fontSize: 16 }}>{'Row ' + id + ' ' + value + ' identity ' + identity}</Text>
  );
});
function DynamicLeaf() {
  const [value, setValue] = React.useState(0);
  controls.dynamic = () => setValue((previous) => previous + 1);
  return <Text style={{ fontSize: 16 }}>{'Dynamic ' + value}</Text>;
}
export function CauseParent() {
  const [model, setModel] = React.useState({
    prop: 0,
    context: 0,
    reference: { value: 1 },
    listValue: 0,
    order: ['a', 'b'],
    mounted: false,
  });
  controls.prop = () => setModel((previous) => ({ ...previous, prop: previous.prop + 1 }));
  controls.context = () => setModel((previous) => ({ ...previous, context: previous.context + 1 }));
  controls.reference = () => setModel((previous) => ({ ...previous, reference: { value: 1 } }));
  controls.listUpdate = () =>
    setModel((previous) => ({ ...previous, listValue: previous.listValue + 1 }));
  controls.listReorder = () =>
    setModel((previous) => ({ ...previous, order: [...previous.order].reverse() }));
  controls.listRemove = () => setModel((previous) => ({ ...previous, order: ['a'] }));
  controls.listAdd = () => setModel((previous) => ({ ...previous, order: ['a', 'b'] }));
  controls.mount = () => setModel((previous) => ({ ...previous, mounted: true }));
  controls.unmount = () => setModel((previous) => ({ ...previous, mounted: false }));
  return (
    <View>
      <Context.Provider value={model.context}>
        <PropLeaf value={model.prop} />
        <HookLeaf />
        <MemoLeaf />
        <ClassLeaf ref={classRef} />
        <ParentLeaf />
        <UnknownLeaf />
        <ContextLeaf />
        <ReferenceLeaf data={model.reference} />
        <ExternalLeaf />
        {model.order.map((id) => (
          <ListLeaf key={id} id={id} value={model.listValue} />
        ))}
        {model.mounted ? <DynamicLeaf /> : null}
      </Context.Provider>
    </View>
  );
}
