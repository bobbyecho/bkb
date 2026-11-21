import type { ComponentPropsWithRef } from 'react';
export function StatusNote({
  className = '',
  ...props
}: ComponentPropsWithRef<'p'>): React.JSX.Element {
  return <p {...props} className={`ui-status-note ${className}`} />;
}
