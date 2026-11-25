import type { ReactNode } from 'react';

export interface DetailFact {
  label: string;
  value: ReactNode;
  // Technical data (paths, times, ports, ids) in the mono type; names stay regular text.
  mono?: boolean;
  // A long path cut from its start, so the file name and line stay visible. The full text stays
  // in the page (screen readers read it) and is the tooltip.
  pathStart?: string;
}

// Label and value rows in two aligned columns: the label secondary, the value selectable.
export function DetailFacts({
  facts,
  label,
  flush = false,
}: {
  facts: DetailFact[];
  label?: string;
  // Separators across the whole pane, ignoring the pane's own padding (see --detail-inset).
  flush?: boolean;
}): React.JSX.Element {
  return (
    <dl
      className={flush ? 'ui-detail-facts ui-detail-facts--flush' : 'ui-detail-facts'}
      aria-label={label}
    >
      {facts.map((fact) => (
        <div key={fact.label} className="ui-detail-facts__row">
          <dt>{fact.label}</dt>
          {fact.pathStart !== undefined ? (
            <dd className="code ui-detail-facts__path" title={fact.pathStart}>
              <bdi dir="ltr">{fact.pathStart}</bdi>
            </dd>
          ) : (
            <dd className={fact.mono ? 'code' : undefined}>{fact.value}</dd>
          )}
        </div>
      ))}
    </dl>
  );
}
