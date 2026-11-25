import type { NetworkRow, NetworkBody, NetworkData } from '@bkb/protocol';
import { PanelSection } from './ui/Layout';
import { DataTable } from './ui/DataTable';
import { DetailPanel } from './ui/DetailPanel';
import type { DetailControls } from './ui/InspectionPane';
import { StatusBadge } from './ui/StatusBadge';
export function NetworkDetail({
  row,
  controls,
}: {
  row: NetworkRow;
  controls: DetailControls;
}): React.JSX.Element {
  const event = row.start ?? row.latest;
  const response = row.end?.response;
  const failed = /^[45]|error|fail|abort|timeout/i.test(row.status);
  return (
    <DetailPanel
      label="Request details"
      lead={event.method}
      badge={<StatusBadge tone={failed ? 'danger' : 'neutral'}>{row.status}</StatusBadge>}
      facts={[
        { label: 'URL', value: event.url, mono: true },
        {
          label: 'Duration',
          value:
            row.end?.durationMs === undefined
              ? 'Unavailable'
              : row.end.durationMs.toFixed(1) + ' ms',
          mono: true,
        },
        { label: 'Time', value: new Date(event.timestamp).toLocaleTimeString(), mono: true },
        { label: 'Transport', value: event.transport },
        { label: 'Completion', value: row.end?.boundary ?? 'Waiting for a response' },
        ...(row.end?.responseUrl
          ? [
              {
                label: 'Final URL',
                value: row.end.responseUrl + (row.end.redirected ? ' (redirected)' : ''),
                mono: true,
              },
            ]
          : []),
      ]}
      controls={controls}
      tone="plain"
    >
      {(!row.start || !row.end) && (
        <PanelSection>
          {!row.start && (
            <p role="status">Start event is no longer retained. Details may be incomplete.</p>
          )}
          {!row.end && (
            <p role="status">
              {row.status === 'Disconnected'
                ? 'Runtime disconnected before completion was recorded.'
                : 'No terminal event retained yet.'}
            </p>
          )}
        </PanelSection>
      )}
      <NetworkDataSection label="Request" data={event.request} />
      <NetworkDataSection label="Response" data={response} />
    </DetailPanel>
  );
}
function NetworkDataSection({
  label,
  data,
  body,
}: {
  label: string;
  data?: NetworkData | undefined;
  body?: NetworkBody | undefined;
}): React.JSX.Element {
  const preview = body ?? data?.body;
  const headers = Object.entries(data?.headers ?? {});
  return (
    <PanelSection>
      <h3>{label} headers</h3>
      {headers.length ? (
        <DataTable caption={label + ' headers'} headers={['Name', 'Value']} layout="fit">
          {headers.map(([name, value]) => (
            <tr key={name}>
              <th scope="row" className="code">
                {name}
              </th>
              <td className="code path">{value}</td>
            </tr>
          ))}
        </DataTable>
      ) : (
        <p>No headers captured.</p>
      )}
      <h3>{label} body</h3>
      <p>{preview?.reason ?? 'No preview recorded.'}</p>
      {preview?.state === 'captured' && (
        <pre aria-label={label + ' body preview'}>
          {typeof preview.value === 'string'
            ? preview.value
            : JSON.stringify(preview.value, null, 2)}
        </pre>
      )}
    </PanelSection>
  );
}
