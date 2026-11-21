export function rendererScenario(React) {
  const controls = {};
  const Context = React.createContext(0);
  const leaves = rendererLeaves(React, controls, Context);
  function Parent() {
    const [value, setValue] = React.useState(0);
    const [data, setData] = React.useState({ value: 1 });
    const [context, setContext] = React.useState(0);
    const [mounted, setMounted] = React.useState(false);
    controls.prop = () => setValue((previous) => previous + 1);
    controls.reference = () => setData({ value: 1 });
    controls.context = () => setContext((previous) => previous + 1);
    controls.mount = () => setMounted(true);
    controls.unmount = () => setMounted(false);
    return React.createElement(
      Context.Provider,
      { value: context },
      React.createElement(leaves.PropLeaf, { value }),
      React.createElement(leaves.ReferenceLeaf, { data }),
      React.createElement(leaves.HookLeaf),
      React.createElement(leaves.PureLeaf, { ref: leaves.rememberClass }),
      React.createElement(leaves.MemoLeaf),
      React.createElement(leaves.ContextLeaf),
      React.createElement(leaves.PlainLeaf),
      mounted ? React.createElement(leaves.DynamicLeaf, { value }) : null,
    );
  }
  return { Parent, controls };
}
function rendererLeaves(React, controls, Context) {
  function PropLeaf({ value }) {
    return React.createElement('text', null, String(value));
  }
  function ReferenceLeaf({ data }) {
    return React.createElement('text', null, String(data.value));
  }
  function PlainLeaf() {
    return React.createElement('text', null, 'plain');
  }
  function DynamicLeaf({ value }) {
    return React.createElement('text', null, String(value));
  }
  const HookLeaf = React.memo(function HookLeaf() {
    const [value, setValue] = React.useState(0);
    controls.hook = () => setValue((previous) => previous + 1);
    return React.createElement('text', null, String(value));
  });
  const MemoLeaf = React.memo(function MemoLeaf() {
    return React.createElement('text', null, 'memo');
  });
  const ContextLeaf = React.memo(function ContextLeaf() {
    return React.createElement('text', null, String(React.useContext(Context)));
  });
  class PureLeaf extends React.PureComponent {
    state = { value: 0 };
    render() {
      return React.createElement('text', null, String(this.state.value));
    }
  }
  function rememberClass(instance) {
    controls.class = () => instance.setState((previous) => ({ value: previous.value + 1 }));
  }
  return {
    PropLeaf,
    ReferenceLeaf,
    PlainLeaf,
    DynamicLeaf,
    HookLeaf,
    MemoLeaf,
    ContextLeaf,
    PureLeaf,
    rememberClass,
  };
}
