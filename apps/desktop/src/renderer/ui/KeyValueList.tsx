export interface KeyValueEntry {
  key: string;
  value: string;
}

// Name and value in two aligned columns; long values wrap in full. Text is selectable, so a
// value can be copied by hand; there are no per-row actions.
export function KeyValueList({
  label,
  entries,
}: {
  label: string;
  entries: KeyValueEntry[];
}): React.JSX.Element {
  return (
    <dl className="ui-kv-list" aria-label={label}>
      {entries.map((entry, index) => (
        <div key={index} className="ui-kv-list__row">
          <dt className="ui-kv-list__key">{entry.key}</dt>
          <dd className="ui-kv-list__value">{entry.value || '(empty)'}</dd>
        </div>
      ))}
    </dl>
  );
}

// A section of rows with its title and count, open by default; the summary row folds it.
export function KeyValueSection({
  title,
  entries,
}: {
  title: string;
  entries: KeyValueEntry[];
}): React.JSX.Element {
  return (
    <details className="ui-kv-section" open>
      <summary className="ui-kv-section__summary">
        <span className="ui-kv-section__title">{title}</span>
        <span className="ui-kv-section__count">{entries.length}</span>
      </summary>
      <KeyValueList label={title} entries={entries} />
    </details>
  );
}
