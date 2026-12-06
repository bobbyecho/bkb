import type { ReactNode } from 'react';
import { Icon } from './Icon';

// A centred "nothing here yet" panel: a soft icon badge (or, for the one screen that has it, a
// small illustration), what is going on, what to do next.
export function EmptyState({
  icon,
  art,
  title,
  children,
  actions,
  role = 'status',
}: {
  icon?: 'terminal' | 'search' | 'network' | 'image' | 'storage';
  art?: ReactNode;
  title: string;
  children?: ReactNode;
  actions?: ReactNode;
  role?: 'status' | 'alert';
}): React.JSX.Element {
  return (
    <div className="ui-empty" role={role}>
      {art ??
        (icon && (
          <span className="ui-empty__badge" aria-hidden="true">
            <Icon name={icon} size={40} />
          </span>
        ))}
      <h2>{title}</h2>
      {children && <div className="ui-empty__text">{children}</div>}
      {actions && <div className="ui-empty__actions">{actions}</div>}
    </div>
  );
}
