import type { StoreUpdateRow, Target } from '@bkb/protocol';
import { useCallback } from 'react';
import { PanelSection } from './ui/Layout';
import { DetailPanel } from './ui/DetailPanel';
import type { DetailControls } from './ui/InspectionPane';
import { PluginJump, createdInFact } from './PluginSource';
import { ValueDiff } from './ui/ValueDiff';
import { formatUpdateTime, storeUpdateRows } from './store-update-rows';
import { sendStateCommand } from './plugin-requests';
import { RemoteValueView } from './RemoteValueView';
import { useRemoteValue } from './use-remote-value';

// One store update: which store and action, when, from where, and what changed.
export function ZustandDetail({
  row,
  target,
  controls,
}: {
  row: StoreUpdateRow;
  target: Target;
  controls: DetailControls;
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
    <DetailPanel
      label="Store update"
      lead={
        <>
          {update.action}
          {row.count > 1 && <span className="muted">×{row.count}</span>}
        </>
      }
      actions={<PluginJump target={target} eventId={row.id} source={update.source} />}
      facts={[
        { label: 'Store', value: update.store },
        { label: 'Time', value: formatUpdateTime(row.timestamp), mono: true },
        createdInFact(update.source),
      ]}
      controls={controls}
      tone="plain"
    >
      {update.duringAsyncAction && (
        <p role="note">
          Made while the async action {update.action} was running. It most likely comes from that
          action, but another part of the app may have set it in the same window.
        </p>
      )}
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
    </DetailPanel>
  );
}
