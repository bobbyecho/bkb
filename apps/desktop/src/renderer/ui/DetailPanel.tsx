import type { ReactNode } from 'react';
import { Button, IconButton } from './Button';
import { Icon } from './Icon';

// The detail of a selected list row, shared by the side pane and the in-list accordion: a bar
// with its actions and a close control, then the content.
export function DetailPanel({
  label,
  lead,
  actions,
  close,
  title,
  children,
  footer,
}: {
  label: string;
  lead?: ReactNode;
  actions?: ReactNode;
  close: () => void;
  title?: string;
  children: ReactNode;
  footer?: ReactNode;
}): React.JSX.Element {
  return (
    <aside className="event-detail" aria-label={label}>
      <header className="detail-bar">
        {lead}
        <div className="detail-bar__actions">
          {actions}
          <IconButton label="Close details" variant="ghost" size="compact" onClick={close}>
            <Icon name="close" size={20} />
          </IconButton>
        </div>
      </header>
      <section className="detail-content" aria-label={label + ' content'}>
        {title && <h3>{title}</h3>}
        {children}
      </section>
      {footer}
    </aside>
  );
}

export function CopyButton({
  title,
  label,
  onCopy,
  disabled = false,
}: {
  title: string;
  label: string;
  onCopy: () => void;
  disabled?: boolean;
}): React.JSX.Element {
  return (
    <Button size="compact" title={title} disabled={disabled} onClick={onCopy}>
      <Icon name="copy" size={16} />
      {label}
    </Button>
  );
}
