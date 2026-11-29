import { useEffect, useState } from 'react';
import { DEFAULT_NETWORK_BODY_LIMIT_MB, NETWORK_BODY_LIMITS_MB } from '@bkb/protocol';
import { Button } from './ui/Button';
import { SegmentedControl } from './ui/SegmentedControl';
import { SettingRow, SettingsCard } from './ui/SettingRow';
import { Switch } from './ui/Switch';
import { useDevicePanel, useMirrorStatsSetting } from './use-device-panel';
import { useNetworkBodyLimit } from './use-network-body-limit';
import { applyTheme, readThemePreference } from './use-theme';
import type { ThemePreference } from './use-theme';

export function RestoreDefaults({
  onClick,
  label = 'Restore defaults',
}: {
  onClick: () => void;
  // A longer name for assistive technology when the button restores more than its card.
  label?: string;
}): React.JSX.Element {
  return (
    <Button size="compact" variant="ghost" aria-label={label} title={label} onClick={onClick}>
      Restore defaults
    </Button>
  );
}

export function PreferencesGeneral(): React.JSX.Element {
  const [theme, setTheme] = useState<ThemePreference>(readThemePreference);
  useEffect(() => {
    applyTheme(theme);
    localStorage.setItem('bkb.theme', theme);
  }, [theme]);
  return (
    <SettingsCard
      title="Appearance"
      action={<RestoreDefaults onClick={() => setTheme('system')} />}
    >
      <SettingRow label="Theme" description="System follows your operating system.">
        <SegmentedControl<ThemePreference>
          label="Theme"
          value={theme}
          onChange={setTheme}
          options={[
            { value: 'system', label: 'System' },
            { value: 'light', label: 'Light' },
            { value: 'dark', label: 'Dark' },
          ]}
        />
      </SettingRow>
    </SettingsCard>
  );
}

export function PreferencesDevice(): React.JSX.Element {
  const panel = useDevicePanel();
  const [stats, setStats] = useMirrorStatsSetting();
  return (
    <SettingsCard
      title="Device preview"
      action={
        <RestoreDefaults
          onClick={() => {
            panel.setEnabled(true);
            setStats(false);
          }}
        />
      }
    >
      <SettingRow
        label="Show the device panel and live preview"
        description="Turn this off to stop mirroring the device. Reload still works with its shortcut."
      >
        <Switch
          label="Show the device panel and live preview"
          checked={panel.enabled}
          onChange={panel.setEnabled}
        />
      </SettingRow>
      <SettingRow
        label="Show frame rate and input delay"
        description="Adds the frames per second and the time from an input to the next frame over the live preview. The delay is an estimate."
      >
        <Switch label="Show frame rate and input delay" checked={stats} onChange={setStats} />
      </SettingRow>
    </SettingsCard>
  );
}

export function PreferencesMemory(): React.JSX.Element {
  const [megabytes, setMegabytes] = useNetworkBodyLimit();
  return (
    <SettingsCard
      title="Captured values"
      action={<RestoreDefaults onClick={() => setMegabytes(DEFAULT_NETWORK_BODY_LIMIT_MB)} />}
    >
      <SettingRow
        label="Memory for full bodies and long values"
        description="Copy reads full request and response bodies, and the Console detail reads long log arguments, from this memory. When it is full the oldest go first and Copy falls back to the preview."
      >
        <SegmentedControl
          label="Memory for full bodies and long values"
          value={String(megabytes)}
          onChange={(value) => setMegabytes(Number(value))}
          options={NETWORK_BODY_LIMITS_MB.map((value) => ({
            value: String(value),
            label: `${value} MB`,
          }))}
        />
      </SettingRow>
    </SettingsCard>
  );
}
