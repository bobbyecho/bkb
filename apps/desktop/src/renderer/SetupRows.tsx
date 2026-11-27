import type { ReactNode } from 'react';
import { Icon } from './ui/Icon';
import { ActionGroup } from './ui/Layout';
import { StatusBadge } from './ui/StatusBadge';

export type SetupState = 'done' | 'needed' | 'optional';

export interface SetupItem {
  name: string;
  state: SetupState;
  detail: ReactNode;
  action?: ReactNode;
}

const tones = { done: 'success', needed: 'warning', optional: 'neutral' } as const;
const labels = { done: 'Done', needed: 'To do', optional: 'Optional' } as const;

// Optional steps never count against progress: only what BKB needs to connect does.
export function SetupSummary({ items }: { items: SetupItem[] }): React.JSX.Element {
  const done = items.filter((item) => item.state === 'done').length;
  const total = done + items.filter((item) => item.state === 'needed').length;
  const text = done === total ? 'Ready to connect.' : `${done} of ${total} required steps done.`;
  return (
    <div className="setup-summary">
      <progress max={total} value={done} aria-label="Required setup steps done" />
      <p>{text}</p>
    </div>
  );
}

function SetupMarker({ state }: { state: SetupState }): React.JSX.Element {
  return (
    <span className="setup-marker" data-state={state} aria-hidden="true">
      {state === 'done' && <Icon name="check" />}
    </span>
  );
}

// The first step still to do is the one to take next, so it is marked in words and fill.
export function SetupRow({
  item,
  isNext,
}: {
  item: SetupItem;
  isNext: boolean;
}): React.JSX.Element {
  return (
    <li className="setup-row" data-state={item.state} data-next={isNext || undefined}>
      <SetupMarker state={item.state} />
      <div className="setup-row__main">
        <div className="setup-row__title">
          <strong>{item.name}</strong>
          <StatusBadge tone={tones[item.state]}>{isNext ? 'Next' : labels[item.state]}</StatusBadge>
        </div>
        <div className="setup-detail">{item.detail}</div>
      </div>
      {item.action && <ActionGroup className="setup-row__actions">{item.action}</ActionGroup>}
    </li>
  );
}
