import type { ComponentPropsWithRef } from 'react';

export function SelectableRow({
  selected,
  className = '',
  ...props
}: ComponentPropsWithRef<'button'> & { selected: boolean }): React.JSX.Element {
  return (
    <button
      {...props}
      type="button"
      aria-pressed={selected}
      className={`ui-row ${selected ? 'selected' : ''} ${className}`}
    />
  );
}
