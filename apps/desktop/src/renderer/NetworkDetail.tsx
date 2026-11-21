import type { NetworkRow, NetworkBody, NetworkData } from '@bkb/protocol';
import { PanelSection } from './ui/Layout';
import { DataTable } from './ui/DataTable';
export function NetworkDetail({ row }: { row: NetworkRow }): React.JSX.Element {
  const event = row.start ?? row.latest;
  const response = row.end?.response;
  return (
    <>
      <PanelSection>
        <h2>Request details</h2>
        <p className="code path">
          {event.method} {event.url}
        </p>
        <p>
          Status: {row.status} · Transport: {event.transport}
        </p>
        <p>
          Started: {new Date(event.timestamp).toLocaleTimeString()} · Duration:{' '}
          {row.end?.durationMs === undefined
            ? 'Unavailable'
            : row.end.durationMs.toFixed(1) + ' ms'}
        </p>
        <p>Completion boundary: {row.end?.boundary ?? 'Waiting for a response'}</p>
        {row.end?.responseUrl && (
          <p className="code path">
            Final URL: {row.end.responseUrl}
            {row.end.redirected ? ' (redirected)' : ''}
          </p>
        )}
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
      <NetworkDataSection label="Request" data={event.request} />
      <NetworkDataSection label="Response" data={response} />
    </>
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
        <DataTable caption={label + ' headers'} headers={['Name', 'Value']}>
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
