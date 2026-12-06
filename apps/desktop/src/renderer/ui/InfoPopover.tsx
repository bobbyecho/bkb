import { useId } from 'react';
import type { ReactNode } from 'react';
import { Button } from './Button';

// A compact trigger that keeps secondary details (limits, coverage, policy) off the
// primary surface. The native popover handles Escape, outside clicks and focus return.
export function InfoPopover({
  label,
  title,
  children,
  size = 'compact',
  className,
}: {
  label: ReactNode;
  title: string;
  children: ReactNode;
  // A toolbar trigger matches the toolbar's other buttons.
  size?: 'compact' | 'default';
  className?: string;
}): React.JSX.Element {
  const id = useId();
  return (
    <>
      <Button
        size={size}
        variant="ghost"
        className={className}
        popoverTarget={id}
        title={title}
        aria-label={title}
      >
        {label}
      </Button>
      <div id={id} className="ui-popover" popover="auto" role="dialog" aria-label={title}>
        {children}
      </div>
    </>
  );
}
