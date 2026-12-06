import { useState } from 'react';
import type { NetworkData, NetworkRow } from '@bkb/protocol';
import { Tabs } from './ui/Tabs';
import { KeyValueSection } from './ui/KeyValueList';
import { NetworkBodyView } from './NetworkBodyView';
import { queryParameters } from './network-body';
import type { NetworkCopy } from './use-network-bodies';

type Side = 'response' | 'request';

function HeaderList({ data }: { data: NetworkData | undefined }): React.JSX.Element {
  const entries = Object.entries(data?.headers ?? {}).map(([key, value]) => ({ key, value }));
  if (!entries.length) return <p className="network-exchange__line">No headers captured.</p>;
  return <KeyValueSection title="Headers" entries={entries} />;
}

// The Response and Request tabs. Each shows its headers (and the request its query parameters),
// then the body, which takes the remaining height.
export function NetworkExchange({
  row,
  actions,
  image,
}: {
  row: NetworkRow;
  actions: NetworkCopy;
  // The request loads an image: its response body is binary and BKB does not show it.
  image: boolean;
}): React.JSX.Element {
  // A request without a response opens on what it sent: the Response tab would be empty.
  const [side, setSide] = useState<Side>(row.end?.outcome === 'response' ? 'response' : 'request');
  const event = row.start ?? row.latest;
  const data = side === 'response' ? row.end?.response : event.request;
  const query = side === 'request' ? queryParameters(event.url) : [];
  return (
    <div className="network-exchange">
      <Tabs<Side>
        label="Exchange side"
        panelId="network-exchange-panel"
        value={side}
        options={[
          { value: 'response', label: 'Response' },
          { value: 'request', label: 'Request' },
        ]}
        onChange={setSide}
      />
      <div id="network-exchange-panel" role="tabpanel" className="network-exchange__panel">
        {query.length > 0 && <KeyValueSection title="Query" entries={query} />}
        {side === 'response' && !row.end ? (
          <p className="network-exchange__line">No response yet.</p>
        ) : (
          <>
            <HeaderList data={data} />
            {side === 'response' && image && data?.body.state !== 'captured' ? (
              <p className="network-body__line">Binary image, not shown</p>
            ) : (
              <NetworkBodyView
                key={side}
                label={side}
                body={data?.body}
                contentType={data?.headers['content-type'] ?? ''}
                copyBody={actions.copyBody}
              />
            )}
          </>
        )}
      </div>
    </div>
  );
}
