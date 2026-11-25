import type { ReactNode } from 'react';

// A group of settings on one card. Its rows are divided by lines that run from edge to edge of
// the card.
export function SettingsCard({
  title,
  action,
  children,
}: {
  title?: string;
  // One control at the end of the title row (Restore defaults).
  action?: ReactNode;
  children: ReactNode;
}): React.JSX.Element {
  return (
    <section className="ui-settings-card" aria-label={title}>
      {(title || action) && (
        <header className="ui-settings-card__head">
          {title && <h2>{title}</h2>}
          {action}
        </header>
      )}
      {children}
    </section>
  );
}

// One setting: its name and one line of help on the left, its control on the right. A problem
// with the value shows under the help in the danger colour. `stacked` puts the control below,
// for wide ones (a path, a list of arguments).
export function SettingRow({
  label,
  description,
  error,
  stacked = false,
  children,
}: {
  label: string;
  description?: ReactNode;
  error?: string | undefined;
  stacked?: boolean;
  children?: ReactNode;
}): React.JSX.Element {
  return (
    <div className={stacked ? 'ui-setting ui-setting--stacked' : 'ui-setting'}>
      <div className="ui-setting__text">
        <span className="ui-setting__label">{label}</span>
        {description && <span className="ui-setting__help">{description}</span>}
        {error && (
          <span className="ui-setting__error" role="alert">
            {error}
          </span>
        )}
      </div>
      {children && <div className="ui-setting__control">{children}</div>}
    </div>
  );
}
