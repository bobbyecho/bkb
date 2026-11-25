import type { NetworkRow, NetworkData } from '@bkb/protocol';
import { PanelSection } from './ui/Layout';
import { DataTable } from './ui/DataTable';
import { CopyButton, DetailPanel } from './ui/DetailPanel';
import type { DetailFact } from './ui/DetailFacts';
import type { DetailControls } from './ui/InspectionPane';
import { ActionMenu } from './ui/ActionMenu';
import { methodTone, statusTone } from './network-tone';
import { bodyJson, requestAsCurl, requestAsJson } from './network-copy';
import { useCopyText } from './use-copy-text';
function requestFacts(row: NetworkRow): DetailFact[] {
  const event = row.start ?? row.latest;
  return [
    { label: 'URL', value: event.url, mono: true },
    {
      label: 'Duration',
      value:
        row.end?.durationMs === undefined ? 'Unavailable' : row.end.durationMs.toFixed(1) + ' ms',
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
  ];
}

export function NetworkDetail({
  row,
  controls,
}: {
  row: NetworkRow;
  controls: DetailControls;
}): React.JSX.Element {
  const event = row.start ?? row.latest;
  const copy = useCopyText();
  return (
    <DetailPanel
      label="Request details"
      lead={<span className={'ui-tone ui-tone--' + methodTone(event.method)}>{event.method}</span>}
      badge={<span className={'ui-tone ui-tone--' + statusTone(row)}>{row.status}</span>}
      actions={
        <ActionMenu
          label="Copy request as"
          text="Copy as"
          items={[
            {
              id: 'json',
              label: 'Copy as JSON',
              description: 'Method, URL, status, headers and bodies as captured.',
              onSelect: () => copy(requestAsJson(row), 'the request as JSON'),
            },
            {
              id: 'curl',
              label: 'Copy as cURL',
              description: 'A curl command with the captured headers and body.',
              onSelect: () => copy(requestAsCurl(row), 'the request as cURL'),
            },
          ]}
        />
      }
      facts={requestFacts(row)}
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
      <NetworkDataSection label="Request" data={event.request} copy={copy} />
      <NetworkDataSection label="Response" data={row.end?.response} copy={copy} />
    </DetailPanel>
  );
}
function NetworkDataSection({
  label,
  data,
  copy,
}: {
  label: string;
  data?: NetworkData | undefined;
  copy: (text: string, what: string) => void;
}): React.JSX.Element {
  const preview = data?.body;
  const json = bodyJson(preview);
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
      <div className="detail-section-head">
        <h3>{label} body</h3>
        <CopyButton
          label="Copy JSON"
          title={
            json ? 'Copy the ' + label.toLowerCase() + ' body as JSON' : 'This body is not JSON'
          }
          disabled={!json}
          onCopy={() => json && copy(json, 'the ' + label.toLowerCase() + ' body')}
        />
      </div>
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
