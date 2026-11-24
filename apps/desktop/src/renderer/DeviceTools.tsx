import type { LiveButton } from '@bkb/protocol';
import { IconButton } from './ui/Button';
import { Icon } from './ui/Icon';

const BUTTONS: Array<{
  button: LiveButton;
  label: string;
  icon: 'back' | 'home' | 'recents' | 'drawer';
}> = [
  { button: 'back', label: 'Back', icon: 'back' },
  { button: 'home', label: 'Home', icon: 'home' },
  { button: 'recents', label: 'Recents', icon: 'recents' },
  { button: 'drawer', label: 'App drawer', icon: 'drawer' },
];

// The device's navigation buttons under the screen.
export function DeviceTools({ disabled }: { disabled: boolean }): React.JSX.Element {
  return (
    <div className="device-tools" role="toolbar" aria-label="Device buttons">
      {BUTTONS.map(({ button, label, icon }) => (
        <IconButton
          key={button}
          label={label}
          variant="ghost"
          disabled={disabled}
          onClick={() => {
            void window.bkb.liveInput({ type: 'button', button }).catch(() => undefined);
          }}
        >
          <Icon name={icon} size={20} />
        </IconButton>
      ))}
    </div>
  );
}
