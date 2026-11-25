import type { ReactNode } from 'react';
import { Button } from './Button';
import { Icon } from './Icon';

// Text the reader may need to select and scroll: a log argument, a Network body. It keeps the
// real line breaks, scrolls inside its own box and can take the keyboard focus. `fill` makes it
// take the height its parent leaves; otherwise it grows with the text up to a maximum.
// `copy` adds an icon-only Copy button (named for screen readers only) in the top-right corner,
// always visible, which stays in place while the text scrolls.
export function ContentBox({
  label,
  text,
  fill = false,
  copy,
  children,
}: {
  label: string;
  text: string;
  fill?: boolean;
  // The button's accessible name (for example "Copy argument 2"); it has no visible text or
  // tooltip.
  copy?: { label: string; onCopy: () => void };
  // A notice under the text, inside the scrolling area.
  children?: ReactNode;
}): React.JSX.Element {
  const box = (
    <div
      className={fill ? 'ui-content-box ui-content-box--fill' : 'ui-content-box'}
      data-copy={copy ? '' : undefined}
      tabIndex={0}
      aria-label={label}
    >
      <pre className="ui-content-box__text">{text}</pre>
      {children}
    </div>
  );
  if (!copy) return box;
  return (
    <div className={fill ? 'ui-content-frame ui-content-frame--fill' : 'ui-content-frame'}>
      {box}
      <Button
        variant="ghost"
        size="compact"
        aria-label={copy.label}
        className="ui-icon-button ui-content-frame__copy"
        onClick={copy.onCopy}
      >
        <Icon name="copy" size={16} />
      </Button>
    </div>
  );
}
