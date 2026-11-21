import type { ComponentPropsWithRef } from 'react';

export function SelectableRow({
  selected,
  variant = 'default',
  className = '',
  ...props
}: ComponentPropsWithRef<'button'> & {
  selected: boolean;
  variant?: 'default' | 'log';
}): React.JSX.Element {
  return (
    <button
      {...props}
      type="button"
      aria-pressed={selected}
      className={`ui-row ui-row--${variant} ${selected ? 'selected' : ''} ${className}`}
    />
  );
}
