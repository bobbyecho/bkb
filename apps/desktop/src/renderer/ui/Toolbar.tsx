import type { CSSProperties, ReactNode } from 'react';
import { TextField } from './Fields';
import { Button } from './Button';
import { Icon } from './Icon';
import { InfoPopover } from './InfoPopover';

// One compact toolbar for list tools: search and the end actions always sit together; the
// selects share the row on a wide pane and fill the width below it (see .ui-toolbar). A
// segmented control that chooses what the list shows goes in `segments`, between the search and
// the selects, and gets a row of its own on a narrow pane.
export function Toolbar({
  search,
  segments,
  selects,
  selectCount = 0,
  actions,
}: {
  search: {
    value: string;
    onChange: (value: string) => void;
    label: string;
    placeholder?: string;
    title?: string;
    maxLength?: number;
  };
  segments?: ReactNode;
  selects?: ReactNode;
  selectCount?: number;
  actions?: ReactNode;
}): React.JSX.Element {
  return (
    <div
      className="ui-toolbar"
      role="search"
      style={{ '--select-count': selectCount } as CSSProperties}
    >
      <TextField
        className="ui-toolbar__search"
        type="search"
        maxLength={search.maxLength ?? 512}
        aria-label={search.label}
        title={search.title ?? search.label}
        placeholder={search.placeholder ?? search.label}
        value={search.value}
        onChange={(event) => search.onChange(event.target.value)}
      />
      {segments && <div className="ui-toolbar__segments">{segments}</div>}
      {selectCount > 0 && <div className="ui-toolbar__selects">{selects}</div>}
      {actions && <div className="ui-toolbar__actions">{actions}</div>}
    </div>
  );
}

// The red Clear button every list tool shows; the label drops away on a narrow pane.
export function ClearButton({
  label,
  disabled,
  onClick,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
}): React.JSX.Element {
  return (
    <Button
      className="ui-toolbar__button"
      variant="destructive"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
    >
      <Icon name="trash" size={20} />
      <span className="ui-toolbar__button-label">{label}</span>
    </Button>
  );
}

// Pause stops capture so nothing more is kept; Play starts it again.
export function PauseButton({
  paused,
  disabled = false,
  onToggle,
}: {
  paused: boolean;
  disabled?: boolean;
  onToggle: () => void;
}): React.JSX.Element {
  const label = paused ? 'Resume capture' : 'Pause capture';
  return (
    <Button
      // Solid dark when the button offers Play, outlined while capturing (it offers Pause).
      variant={paused ? 'primary' : 'secondary'}
      className="ui-toolbar__button ui-toolbar__button--icon"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onToggle}
    >
      <Icon name={paused ? 'play' : 'pause'} size={20} />
    </Button>
  );
}

// Switches a list between oldest first (the default, read like a log) and newest first. The
// arrow shows the current order; pressed means newest first.
export function OrderButton({
  newestFirst,
  onToggle,
}: {
  newestFirst: boolean;
  onToggle: () => void;
}): React.JSX.Element {
  const title = newestFirst ? 'Newest first. Show oldest first' : 'Oldest first. Show newest first';
  return (
    <Button
      variant="secondary"
      className="ui-toolbar__button ui-toolbar__button--icon"
      aria-label="Newest first"
      aria-pressed={newestFirst}
      title={title}
      onClick={onToggle}
    >
      <Icon name={newestFirst ? 'order-up' : 'order-down'} size={20} />
    </Button>
  );
}

// Secondary facts about what the list can and cannot show, behind an info button.
export function ToolbarInfo({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}): React.JSX.Element {
  return (
    <InfoPopover
      title={title}
      size="default"
      className="ui-toolbar__button ui-toolbar__button--icon"
      label={<Icon name="info" size={20} />}
    >
      {children}
    </InfoPopover>
  );
}
