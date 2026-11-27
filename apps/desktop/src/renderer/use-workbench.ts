import { useEffect, useRef, useState } from 'react';
import { shortcutAction } from './workbench-shortcut-map';
import type { ShortcutActions } from './workbench-shortcut-map';

export type DrawerTab = 'console' | 'network' | 'renders';

export interface WorkbenchLayout {
  sidebar: boolean;
  drawer: boolean;
  drawerTab: DrawerTab;
  drawerHeight: number;
  palette: boolean;
}

export const DRAWER_HEIGHT = { min: 160, max: 640 } as const;

const initialLayout: WorkbenchLayout = {
  sidebar: true,
  drawer: false,
  drawerTab: 'console',
  drawerHeight: 280,
  palette: false,
};

// Layout is presentation state for this window session only; it is never persisted.
export function useWorkbenchLayout() {
  const [layout, setLayout] = useState(initialLayout);
  const update = (change: Partial<WorkbenchLayout>): void =>
    setLayout((previous) => ({ ...previous, ...change }));
  const toggle = (key: 'sidebar' | 'drawer' | 'palette'): void =>
    setLayout((previous) => ({ ...previous, [key]: !previous[key] }));
  return { layout, update, toggle };
}

// Cmd/Ctrl+B sidebar, +P shows or hides the device panel, +Shift+R Connect, +1..9 tools. Cmd+J and Cmd+K belong to the device panel.
export function useWorkbenchShortcuts(actions: ShortcutActions): void {
  const latest = useRef(actions);
  latest.current = actions;
  useEffect(() => {
    const handle = (event: KeyboardEvent): void => {
      if (event.defaultPrevented || event.repeat || !(event.metaKey || event.ctrlKey)) return;
      if (
        event.target instanceof Element &&
        event.target.closest('[data-shortcut-recording="true"]')
      )
        return;
      const action = shortcutAction(event, latest.current);
      if (!action) return;
      event.preventDefault();
      action();
    };
    window.addEventListener('keydown', handle);
    return () => window.removeEventListener('keydown', handle);
  }, []);
}
