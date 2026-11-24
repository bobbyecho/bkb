import { useEffect, useId, useRef } from 'react';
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
  const menu = useRef<HTMLDivElement>(null);
  // The native light dismiss misses clicks that land on the live screen (it captures the
  // pointer) or on the window's drag area, so any press outside closes the menu here.
  useEffect(() => {
    const close = (event: PointerEvent): void => {
      const element = menu.current;
      if (!element?.matches(':popover-open')) return;
      const target = event.target instanceof Element ? event.target : null;
      // The menu button toggles the menu itself.
      if (target && (element.contains(target) || target.closest(`[popovertarget="${id}"]`))) return;
      element.hidePopover();
    };
    document.addEventListener('pointerdown', close, true);
    return () => document.removeEventListener('pointerdown', close, true);
  }, [id]);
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
      <div ref={menu} id={id} className="ui-popover device-menu" popover="auto" role="menu">
        <MenuItem
          title="Reset & restart Metro"
          text="Clear the Metro cache, restart the bundler, then reopen the app."
          disabled={!canReset}
          run={resetMetro}
        />
        <MenuItem
          title="Refresh device"
          text="Reconnect the screen and the inspector if element inspection stops working."
          disabled={!canRefresh}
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
  run,
}: {
  title: string;
  text: string;
  disabled: boolean;
  run: () => void;
}): React.JSX.Element {
  return (
    <Button
      variant="secondary"
      role="menuitem"
      className="device-menu__item"
      disabled={disabled}
      onClick={(event) => {
        event.currentTarget.closest<HTMLElement>('[popover]')?.hidePopover();
        run();
      }}
    >
      <strong>{title}</strong>
      <span>{text}</span>
    </Button>
  );
}
