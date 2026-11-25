import { Button } from './Button';
import type { ButtonProps } from './Button';
import { Icon } from './Icon';

// The one "Jump to code" control of every detail header. When the location is unknown it stays
// visible and disabled, with the reason as its tooltip.
export function JumpToCode({
  disabledReason,
  busy = false,
  title = 'Open this code in your editor',
  ...props
}: Omit<ButtonProps, 'children' | 'size' | 'title'> & {
  disabledReason?: string | undefined;
  busy?: boolean;
  title?: string;
}): React.JSX.Element {
  return (
    <Button
      {...props}
      size="compact"
      disabled={!!disabledReason || busy || props.disabled}
      title={disabledReason ?? title}
    >
      <Icon name="code" size={16} />
      Jump to code
    </Button>
  );
}
