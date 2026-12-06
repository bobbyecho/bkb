import { isImageRow } from '@bkb/protocol';
import type { NetworkRow, Target } from '@bkb/protocol';
import { DetailPanel } from './ui/DetailPanel';
import type { PanelControls } from './ui/DetailPanel';
import { ActionMenu } from './ui/ActionMenu';
import { methodTone, statusLabel, statusTone } from './network-tone';
import { NetworkSummary } from './NetworkSummary';
import { NetworkExchange } from './NetworkExchange';
import { NetworkImageFacts } from './NetworkImageFacts';
import { useNetworkCopy } from './use-network-bodies';

// The detail of one request: the bar (method, status, Copy as, close), the summary that stays in
// view, the facts of an image request, then the Response and Request tabs whose body box scrolls
// on its own.
export function NetworkDetail({
  row,
  target,
  controls,
}: {
  row: NetworkRow;
  target: Target;
  controls: PanelControls;
}): React.JSX.Element {
  const event = row.start ?? row.latest;
  const actions = useNetworkCopy(target, row);
  const image = isImageRow(row);
  return (
    <DetailPanel
      label="Request details"
      lead={<span className={'ui-tone ui-tone--' + methodTone(event.method)}>{event.method}</span>}
      badge={<span className={'ui-tone ui-tone--' + statusTone(row)}>{statusLabel(row)}</span>}
      actions={
        <ActionMenu
          label="Copy request as"
          text="Copy as"
          items={[
            {
              id: 'json',
              label: 'Copy as JSON',
              description: 'Method, URL, status, headers and the full bodies.',
              onSelect: actions.copyAsJson,
            },
            {
              id: 'curl',
              label: 'Copy as cURL',
              description: 'A curl command with the headers and the full request body.',
              onSelect: actions.copyAsCurl,
            },
          ]}
        />
      }
      controls={controls}
      tone="plain"
      fill
    >
      <NetworkSummary row={row} />
      {image && <NetworkImageFacts row={row} />}
      <NetworkExchange key={row.id} row={row} actions={actions} image={image} />
    </DetailPanel>
  );
}
