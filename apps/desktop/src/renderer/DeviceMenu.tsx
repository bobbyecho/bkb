import { useId } from 'react';
import { Button, IconButton } from './ui/Button';
import { Icon } from './ui/Icon';

interface DeviceMenuProps {
  canReset: boolean;
  canRefresh: boolean;
  resetMetro: () => void;
  refreshDevice: () => void;
}

// Recovery actions for the device panel: a menu button that opens a small popover below it.
export function DeviceMenu({
  canReset,
  canRefresh,
  resetMetro,
  refreshDevice,
}: DeviceMenuProps): React.JSX.Element {
  const id = useId();
  return (
    <>
      <IconButton
        label="Device actions"
        variant="secondary"
        size="compact"
        popoverTarget={id}
        aria-haspopup="menu"
      >
        <Icon name="more" size={20} />
      </IconButton>
      <div id={id} className="ui-popover device-menu" popover="auto" role="menu">
        <MenuItem
          title="Reset & restart Metro"
          text="Clear the Metro cache, restart the bundler, then reopen the app."
          disabled={!canReset}
          popover={id}
          run={resetMetro}
        />
        <MenuItem
          title="Refresh device"
          text="Reconnect the screen and the inspector if element inspection stops working."
          disabled={!canRefresh}
          popover={id}
          run={refreshDevice}
        />
      </div>
    </>
  );
}

function MenuItem({
  title,
  text,
  disabled,
  popover,
  run,
}: {
  title: string;
  text: string;
  disabled: boolean;
  popover: string;
  run: () => void;
}): React.JSX.Element {
  return (
    <Button
      variant="secondary"
      role="menuitem"
      className="device-menu__item"
      disabled={disabled}
      popoverTarget={popover}
      popoverTargetAction="hide"
      onClick={run}
    >
      <strong>{title}</strong>
      <span>{text}</span>
    </Button>
  );
}
