import type { StoreUpdateRow, Target } from '@bkb/protocol';
import { useCallback } from 'react';
import { PanelSection } from './ui/Layout';
import { PluginSource } from './PluginSource';
import { ValueDiff } from './ui/ValueDiff';
import { formatUpdateTime, storeUpdateRows } from './store-update-rows';
import { sendStateCommand } from './plugin-requests';
import { RemoteValueView } from './RemoteValueView';
import { useRemoteValue } from './use-remote-value';

// One store update: which store and action, when, from where, and what changed.
export function ZustandDetail({
  row,
  target,
}: {
  row: StoreUpdateRow;
  target: Target;
}): React.JSX.Element {
  const update = row.update;
  const connected = target.status === 'connected';
  const { storeId } = update;
  const load = useCallback(
    () => sendStateCommand(target, { operation: 'read-state', storeId }),
    [target, storeId],
  );
  const { state, refresh } = useRemoteValue(load, connected, row.id);
  return (
    <>
      <PanelSection>
        <h2>
          {update.store} · {update.action}
        </h2>
        <p>
          {formatUpdateTime(row.timestamp)}
          {row.count > 1 ? ' · latest of ' + row.count + ' identical updates' : ''}
        </p>
        <PluginSource
          target={target}
          eventId={row.id}
          source={update.source}
          meaning="where the store is created"
        />
        {update.duringAsyncAction && (
          <p role="note">
            Made while the async action {update.action} was running. It most likely comes from that
            action, but another part of the app may have set it in the same window.
          </p>
        )}
      </PanelSection>
      <PanelSection>
        <h3>What changed</h3>
        {update.changes.length ? (
          <ValueDiff caption="Store value changes" rows={storeUpdateRows(update)} />
        ) : (
          <p>No readable paths changed.</p>
        )}
        {update.omittedChanges > 0 && (
          <p role="status">
            {update.omittedChanges} more changed paths were left out of this update.
          </p>
        )}
      </PanelSection>
      <PanelSection>
        <h3>State now</h3>
        <p>
          What the store holds at this moment, not as it was at {formatUpdateTime(row.timestamp)}.
        </p>
        <RemoteValueView state={state} refresh={refresh} label={'State of ' + update.store} />
      </PanelSection>
    </>
  );
}
