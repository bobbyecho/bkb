import type { ComponentPropsWithRef } from 'react';

export interface ButtonProps extends ComponentPropsWithRef<'button'> {
  variant?:
    | 'primary'
    | 'secondary'
    | 'success'
    | 'danger'
    | 'destructive'
    | 'info'
    | 'info-solid'
    | 'ghost'
    | 'ghost-danger'
    | 'navigation'
    | 'image';
  size?: 'default' | 'compact';
}

export function Button({
  variant = 'secondary',
  size = 'default',
  className = '',
  type = 'button',
  ...props
}: ButtonProps): React.JSX.Element {
  return (
    <button
      {...props}
      type={type}
      className={`ui-control ui-button ui-button--${variant} ui-control--${size} ${className}`}
    />
  );
}

export function IconButton({
  label,
  className = '',
  ...props
}: ButtonProps & { label: string }): React.JSX.Element {
  return (
    <Button {...props} aria-label={label} title={label} className={`ui-icon-button ${className}`} />
  );
}
