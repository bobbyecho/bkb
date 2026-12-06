import { useId } from 'react';
import type { ReactNode } from 'react';
import { Button } from './Button';

// A compact trigger that keeps secondary details (limits, coverage, policy) off the
// primary surface. The native popover handles Escape, outside clicks and focus return.
export function InfoPopover({
  label,
  title,
  children,
}: {
  label: ReactNode;
  title: string;
  children: ReactNode;
}): React.JSX.Element {
  const id = useId();
  return (
    <>
      <Button size="compact" variant="ghost" popoverTarget={id} title={title}>
        {label}
      </Button>
      <div id={id} className="ui-popover" popover="auto" role="dialog" aria-label={title}>
        {children}
      </div>
    </>
  );
}
