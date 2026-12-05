import type { NetworkRow } from '@bkb/protocol';
import { splitUrl } from './network-body';

const OUTCOME_SENTENCES: Record<string, string> = {
  error: 'The request failed before a response arrived.',
  abort: 'The app aborted the request.',
  timeout: 'The request timed out.',
  interrupted: 'The request was interrupted before it finished (the app reloaded or closed).',
};

interface Fact {
  label: string;
  value: string;
  // What the number measures, as a tooltip.
  title?: string;
}

function summaryFacts(row: NetworkRow): Fact[] {
  const event = row.start ?? row.latest;
  const end = row.end;
  // How far BKB followed the response (headers for fetch, load for XHR) is not shown: it is
  // the normal state of each transport, and a request that failed says why below.
  return [
    {
      label: 'Duration',
      value: end?.durationMs === undefined ? 'Waiting' : end.durationMs.toFixed(1) + ' ms',
      title: 'Elapsed time as the collector measured it, not a DNS, TLS and server split.',
    },
    { label: 'Time', value: new Date(event.timestamp).toLocaleTimeString() },
    { label: 'Transport', value: event.transport },
  ];
}

// What stays in view above the tabs: the address, the query on its own line, the timing facts,
// the final address after a redirect and one sentence when the request did not complete.
export function NetworkSummary({ row }: { row: NetworkRow }): React.JSX.Element {
  const event = row.start ?? row.latest;
  const { address, query } = splitUrl(event.url);
  const end = row.end;
  const failure = end && end.outcome !== 'response' ? OUTCOME_SENTENCES[end.outcome] : undefined;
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
