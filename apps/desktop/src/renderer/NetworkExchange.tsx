import { useState } from 'react';
import type { NetworkData, NetworkRow } from '@bkb/protocol';
import { SegmentedControl } from './ui/SegmentedControl';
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
}: {
  row: NetworkRow;
  actions: NetworkCopy;
}): React.JSX.Element {
  const [side, setSide] = useState<Side>('response');
  const event = row.start ?? row.latest;
  const data = side === 'response' ? row.end?.response : event.request;
  const query = side === 'request' ? queryParameters(event.url) : [];
  return (
    <div className="network-exchange">
      <SegmentedControl<Side>
        label="Exchange side"
        value={side}
        options={[
          { value: 'response', label: 'Response' },
          { value: 'request', label: 'Request' },
        ]}
        onChange={setSide}
      />
      {query.length > 0 && <KeyValueSection title="Query" entries={query} />}
      {side === 'response' && !row.end ? (
        <p className="network-exchange__line">No response yet.</p>
      ) : (
        <>
          <HeaderList data={data} />
          <NetworkBodyView
            key={side}
            label={side}
            body={data?.body}
            contentType={data?.headers['content-type'] ?? ''}
            copyBody={actions.copyBody}
          />
        </>
      )}
    </div>
  );
}
