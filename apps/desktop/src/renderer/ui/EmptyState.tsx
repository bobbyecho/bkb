import type { ReactNode } from 'react';
import { Icon } from './Icon';

// A centred "nothing here yet" panel: a soft icon badge, what is going on, what to do next.
export function EmptyState({
  icon,
  title,
  children,
  actions,
}: {
  icon: 'terminal' | 'search' | 'network' | 'image' | 'storage';
  title: string;
  children?: ReactNode;
  actions?: ReactNode;
}): React.JSX.Element {
  return (
    <div className="ui-empty" role="status">
      <span className="ui-empty__badge" aria-hidden="true">
        <Icon name={icon} size={40} />
      </span>
      <h2>{title}</h2>
      {children && <div className="ui-empty__text">{children}</div>}
      {actions && <div className="ui-empty__actions">{actions}</div>}
    </div>
  );
}
