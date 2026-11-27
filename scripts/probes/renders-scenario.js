import React from 'react';
import { View, Text } from 'react-native';
import { createLogger } from '@bkbdev/core';
import { createRenderObserver } from '@bkbdev/core/renders';
import configuration from './bkb.config.json';

const names = [
  'ProbeParent',
  'PropLeaf',
  'ReferenceLeaf',
  'HookLeaf',
  'ClassLeaf',
  'MemoLeaf',
  'ContextLeaf',
  'PlainLeaf',
  'UnknownLeaf',
  'DynamicLeaf',
];
export const observer = createRenderObserver({ enabled: __DEV__, includeNames: names });
export const logger = createLogger({
  ...configuration,
  app: { ...configuration.app, name: 'Render observer acceptance' },
  renders: observer,
});
const Context = React.createContext(0);
const controls = {};
const invocations = { hook: 0, memo: 0 };
let classInstance;
let endpoint = '';
let lastCommand = 0;

function PropLeaf({ value }) {
  return <Text>{'Prop ' + value}</Text>;
}
function ReferenceLeaf({ data }) {
  return <Text>{'Reference ' + data.value}</Text>;
}
const HookLeaf = React.memo(function HookLeaf() {
  const [count, setCount] = React.useState(0);
  invocations.hook++;
  controls.hook = () => setCount((value) => value + 1);
  return <Text>{'Hook ' + count}</Text>;
});
const MemoLeaf = React.memo(function MemoLeaf() {
  invocations.memo++;
  return <Text>Memo</Text>;
});
const ContextLeaf = React.memo(function ContextLeaf() {
  const value = React.useContext(Context);
  return <Text>{'Context ' + value}</Text>;
});
function PlainLeaf() {
  return <Text>Plain child</Text>;
}
function UnknownLeaf() {
  React.useRef(0);
  return <Text>Opaque hook child</Text>;
}
function DynamicLeaf({ value }) {
  return <Text>{'Dynamic ' + value}</Text>;
}
class ClassLeaf extends React.PureComponent {
  state = { count: 0 };
  render() {
    return <Text>{'Class ' + this.state.count}</Text>;
  }
}
function rememberClass(instance) {
  classInstance = instance;
}
export function configureEndpoint(value) {
  endpoint = value;
}
function execute(command) {
  if (!command || command.id === lastCommand || !controls[command.operation]) return;
  lastCommand = command.id;
  controls[command.operation]();
  global.requestAnimationFrame(() =>
    global.requestAnimationFrame(() =>
      logger.log('BKB render step ' + command.id, { invocations: { ...invocations } }),
    ),
  );
}
async function poll() {
  try {
    const response = await global.fetch(endpoint + '/command');
    execute(await response.json());
  } catch (error) {
    logger.log('BKB render driver error', { message: String(error) });
  }
}
export function ProbeParent() {
  const [model, setModel] = React.useState({
    value: 0,
    reference: { value: 1 },
    context: 0,
    mounted: false,
  });
  controls.prop = () => setModel((previous) => ({ ...previous, value: previous.value + 1 }));
  controls.reference = () => setModel((previous) => ({ ...previous, reference: { value: 1 } }));
  controls.context = () => setModel((previous) => ({ ...previous, context: previous.context + 1 }));
  controls.mount = () => setModel((previous) => ({ ...previous, mounted: true }));
  controls.unmount = () => setModel((previous) => ({ ...previous, mounted: false }));
  controls.class = () => classInstance.setState((previous) => ({ count: previous.count + 1 }));
  React.useEffect(() => {
    const timer = setInterval(() => {
      void poll();
    }, 120);
    logger.log('BKB renders ready', { react: React.version, invocations: { ...invocations } });
    return () => clearInterval(timer);
  }, []);
  return (
    <View style={{ padding: 32 }}>
      <Context.Provider value={model.context}>
        <PropLeaf value={model.value} />
        <ReferenceLeaf data={model.reference} />
        <HookLeaf />
        <ClassLeaf ref={rememberClass} />
        <MemoLeaf />
        <ContextLeaf />
        <PlainLeaf />
        <UnknownLeaf />
        {model.mounted ? <DynamicLeaf value={model.value} /> : null}
      </Context.Provider>
    </View>
  );
}
