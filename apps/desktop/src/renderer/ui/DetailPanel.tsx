import type { ReactNode } from 'react';
import { Button, IconButton } from './Button';
import { DetailFacts } from './DetailFacts';
import type { DetailFact } from './DetailFacts';
import { Icon } from './Icon';
import type { DetailControls } from './detail-controls';

// The detail of a selected list row, shared by the side pane and the in-list accordion, and the
// only owner of the detail header: one primary identity on the left (a StatusBadge beside it for
// a state), the actions, then the close control (Back in a narrow pane that swaps to the detail).
// Facts sit under the bar, or in the footer for short payloads such as a log line.
export type PanelControls = Pick<DetailControls, 'close'> & Partial<DetailControls>;

export function DetailPanel({
  label,
  lead,
  badge,
  actions,
  facts,
  factsAt = 'top',
  flush = true,
  controls,
  tone = 'code',
  title,
  children,
  footer,
  fill = false,
}: {
  label: string;
  lead?: ReactNode;
  badge?: ReactNode;
  actions?: ReactNode;
  facts?: DetailFact[];
  factsAt?: 'top' | 'footer';
  // The facts' separators run from one edge of the pane to the other (the default; pass false
  // inside a container that has no inset).
  flush?: boolean;
  // `wide` is false in a narrow pane that replaces the list: the close control becomes Back.
  controls: PanelControls;
  // `plain` for sections of facts, tables and trees; `code` for a monospace payload.
  tone?: 'code' | 'plain';
  title?: string;
  children?: ReactNode;
  footer?: ReactNode;
  // The content takes the pane's remaining height so one region inside it can scroll on its own.
  fill?: boolean;
}): React.JSX.Element {
  const { close, wide = true, label: paneLabel } = controls;
  const factList = facts?.length ? (
    <DetailFacts facts={facts} label={label + ' facts'} flush={flush} />
  ) : null;
  return (
    <aside className={fill ? 'event-detail event-detail--fill' : 'event-detail'} aria-label={label}>
      <header className="detail-bar">
        <div className="detail-bar__identity">
          {lead}
          {badge}
        </div>
        <div className="detail-bar__actions">
          {actions}
          {wide ? (
            <IconButton label="Close details" variant="ghost" size="compact" onClick={close}>
              <Icon name="close" size={20} />
            </IconButton>
          ) : (
            <Button
              size="compact"
              aria-label={'Back to ' + (paneLabel ?? 'the list')}
              onClick={close}
            >
              <Icon name="back" size={16} />
              Back
            </Button>
          )}
        </div>
      </header>
      {factsAt === 'top' && factList}
      {(children || title) && (
        <section
          className={`detail-content detail-content--${tone}`}
          aria-label={label + ' content'}
        >
          {title && <h3>{title}</h3>}
          {children}
        </section>
      )}
      {factsAt === 'footer' && factList}
      {footer}
    </aside>
  );
}

// What a detail pane shows when the selected row is gone: the same bar, so it can be closed.
export function DetailUnavailable({
  label,
  message,
  controls,
}: {
  label: string;
  message: string;
  controls: PanelControls;
}): React.JSX.Element {
  return (
    <DetailPanel label={label} lead="Unavailable" controls={controls} tone="plain">
      <p role="status">{message}</p>
    </DetailPanel>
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
    <Button size="compact" title={title} aria-label={label} disabled={disabled} onClick={onCopy}>
      <Icon name="copy" size={16} />
      <span className="ui-button__label">{label}</span>
    </Button>
  );
}
