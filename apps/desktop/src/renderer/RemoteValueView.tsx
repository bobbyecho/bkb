import { Button } from './ui/Button';
import { ValueTree } from './ui/ValueTree';
import type { RemoteValue } from './use-remote-value';

// A value read from the app, as a tree, with what to say while it loads or when it is missing.
export function RemoteValueView({
  state,
  refresh,
  label,
}: {
  state: RemoteValue;
  refresh: () => void;
  label: string;
}): React.JSX.Element {
  if (state.kind === 'loading') return <p role="status">Reading the value…</p>;
  if (state.kind === 'unavailable') return <p role="status">{state.reason || 'No value.'}</p>;
  return (
    <>
      <ValueTree value={state.value} label={label} />
      {state.truncated && <p role="status">Parts of this value were left out.</p>}
      <Button onClick={refresh}>Refresh data</Button>
    </>
  );
}
