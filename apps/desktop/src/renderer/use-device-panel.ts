import { usePresentation } from './use-presentation';
import { DEVICE_PANEL_WIDTH } from './presentation-schema';
import type { PresentationPreferences } from './presentation-schema';

type Panel = PresentationPreferences['devicePanel'];

// The right-hand device panel: a saved on/off switch for the whole feature, whether the
// panel is open, and its width. `visible` is what the shell renders.
export function useDevicePanel() {
  const { preferences, update } = usePresentation();
  const panel = preferences.devicePanel;
  const change = (next: Partial<Panel>): void =>
    update((previous) => ({ ...previous, devicePanel: { ...previous.devicePanel, ...next } }));
  return {
    enabled: panel.enabled,
    visible: panel.enabled && panel.open,
    width: panel.width,
    setOpen: (open: boolean): void => {
      if (!panel.enabled && open) return;
      change({ open });
    },
    toggle: (): void => {
      if (panel.enabled) change({ open: !panel.open });
    },
    setWidth: (width: number): void =>
      change({
        width: Math.round(
          Math.min(DEVICE_PANEL_WIDTH.max, Math.max(DEVICE_PANEL_WIDTH.min, width)),
        ),
      }),
    setEnabled: (enabled: boolean): void => change({ enabled, open: enabled ? panel.open : false }),
  };
}

export type DevicePanel = ReturnType<typeof useDevicePanel>;

// The saved switch for the mirror's frame rate and input delay readout.
export function useMirrorStatsSetting(): [boolean, (shown: boolean) => void] {
  const { preferences, update } = usePresentation();
  return [
    preferences.mirrorStats,
    (shown) => update((previous) => ({ ...previous, mirrorStats: shown })),
  ];
}
