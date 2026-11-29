import type { ReactNode } from 'react';

// A settings card the developer opens when needed: its title row is the toggle.
export function FoldCard({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: ReactNode;
}): React.JSX.Element {
  return (
    <details className="ui-settings-card config-fold" aria-label={title}>
      <summary className="ui-settings-card__head">
        <h2>{title}</h2>
        {hint && <span className="config-fold__hint">{hint}</span>}
      </summary>
      {children}
    </details>
  );
}
