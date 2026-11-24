import type { StoreUpdateRow, Target } from '@bkb/protocol';
import { PanelSection } from './ui/Layout';
import { PluginSource } from './PluginSource';
import { ValueDiff } from './ui/ValueDiff';
import { formatUpdateTime, storeUpdateRows } from './store-update-rows';

// One store update: which store and action, when, from where, and what changed.
export function ZustandDetail({
  row,
  target,
}: {
  row: StoreUpdateRow;
  target: Target;
}): React.JSX.Element {
  const update = row.update;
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
    </>
  );
}
