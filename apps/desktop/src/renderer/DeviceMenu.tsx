import { ActionMenu } from './ui/ActionMenu';

interface DeviceMenuProps {
  canReset: boolean;
  canRefresh: boolean;
  resetMetro: () => void;
  refreshDevice: () => void;
}

// Recovery actions for the device panel.
export function DeviceMenu({
  canReset,
  canRefresh,
  resetMetro,
  refreshDevice,
}: DeviceMenuProps): React.JSX.Element {
  return (
    <ActionMenu
      label="Device actions"
      icon="wrench"
      popoverClassName="device-menu"
      items={[
        {
          id: 'reset-metro',
          label: 'Reset & restart Metro',
          description: 'Clear the Metro cache, restart the bundler, then reopen the app.',
          disabled: !canReset,
          onSelect: resetMetro,
        },
        {
          id: 'refresh-device',
          label: 'Refresh device',
          description:
            'Reconnect the screen and the inspector if element inspection stops working.',
          disabled: !canRefresh,
          onSelect: refreshDevice,
        },
      ]}
    />
  );
}
