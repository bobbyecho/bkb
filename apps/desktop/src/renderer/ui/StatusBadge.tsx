import type { ComponentPropsWithRef } from 'react';

interface Props extends ComponentPropsWithRef<'span'> {
  tone?: 'neutral' | 'success' | 'warning' | 'danger';
}

export function StatusBadge({
  tone = 'neutral',
  className = '',
  ...props
}: Props): React.JSX.Element {
  return <span {...props} className={`ui-badge ui-badge--${tone} ${className}`} />;
}
