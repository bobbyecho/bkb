import type { CSSProperties, ReactNode } from 'react';
import { TextField } from './Fields';
import { Button } from './Button';
import { Icon } from './Icon';

// One compact toolbar for list tools: search and the end actions always sit together; the
// selects share the row on a wide pane and fill the width below it (see .ui-toolbar).
export function Toolbar({
  search,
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
      className="ui-toolbar__clear"
      variant="destructive"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
    >
      <Icon name="trash" size={20} />
      <span className="ui-toolbar__clear-label">{label}</span>
    </Button>
  );
}
