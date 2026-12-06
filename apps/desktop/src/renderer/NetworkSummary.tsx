import type { NetworkRow } from '@bkb/protocol';
import { splitUrl } from './network-body';
import { formatDuration } from './network-cell';
import { outcomeSentence } from './network-tone';
import { formatLogTime } from './log-stream';

interface Fact {
  label: string;
  value: string;
  // What the number measures, as a tooltip.
  title?: string;
}

const CAPTURE_LABELS: Record<NetworkRow['latest']['transport'], string> = {
  fetch: 'JavaScript fetch',
  xhr: 'JavaScript XHR',
  'android-okhttp': 'Native (OkHttp)',
};

function summaryFacts(row: NetworkRow): Fact[] {
  const event = row.start ?? row.latest;
  const end = row.end;
  // How far BKB followed the response (headers for fetch, load for XHR) is not shown: it is
  // the normal state of each capture layer, and a request that failed says why below.
  return [
    {
      label: 'Duration',
      value: end?.durationMs === undefined ? 'Waiting' : formatDuration(end.durationMs),
      title: 'Elapsed time as the collector measured it, not a DNS, TLS and server split.',
    },
    { label: 'Time', value: formatLogTime(event.timestamp) },
    {
      label: 'Captured by',
      value: CAPTURE_LABELS[event.transport],
      title: 'The layer of the app that reported this request, not the network protocol.',
    },
  ];
}

// What stays in view above the tabs: the address, the query on its own line, the timing facts,
// the final address after a redirect and, when the request did not complete, one sentence and
// the platform's reason as the app reported it.
export function NetworkSummary({ row }: { row: NetworkRow }): React.JSX.Element {
  const event = row.start ?? row.latest;
  const { address, query } = splitUrl(event.url);
  const end = row.end;
  const failure = outcomeSentence(row);
  return (
    <div className="network-summary">
      <div className="network-url">
        <span className="network-url__address">{address}</span>
        {query && <span className="network-url__query">{query}</span>}
      </div>
      <dl className="network-facts" aria-label="Request facts">
        {summaryFacts(row).map((fact) => (
          <div key={fact.label} className="network-facts__item">
            <dt>{fact.label}</dt>
            <dd title={fact.title}>{fact.value}</dd>
          </div>
        ))}
      </dl>
      {end?.redirected && end.responseUrl && (
        <p className="network-summary__line">
          Redirected to <span className="code">{end.responseUrl}</span>
        </p>
      )}
      {failure && <p className="network-summary__failure">{failure}</p>}
      {failure && end?.error && (
        <p className="network-summary__failure network-summary__reason code">{end.error}</p>
      )}
      {!end && (
        <p className="network-summary__line">
          {row.status === 'Disconnected'
            ? 'The app disconnected before the request finished.'
            : 'Waiting for the response.'}
        </p>
      )}
      {!row.start && (
        <p className="network-summary__line">
          The start of this request is no longer kept, so some details may be missing.
        </p>
      )}
    </div>
  );
}
