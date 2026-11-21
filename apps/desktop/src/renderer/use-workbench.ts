import { useEffect, useRef, useState } from 'react';

export type DrawerTab = 'console' | 'network' | 'renders';

export interface WorkbenchLayout {
  sidebar: boolean;
  dock: boolean;
  dockWidth: number;
  drawer: boolean;
  drawerTab: DrawerTab;
  drawerHeight: number;
  palette: boolean;
}

export const DOCK_WIDTH = { min: 320, max: 720 } as const;
export const DRAWER_HEIGHT = { min: 160, max: 640 } as const;

const initialLayout: WorkbenchLayout = {
  sidebar: true,
  dock: false,
  dockWidth: 420,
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
  const toggle = (key: 'sidebar' | 'dock' | 'drawer' | 'palette'): void =>
    setLayout((previous) => ({ ...previous, [key]: !previous[key] }));
  return { layout, update, toggle };
}

export interface ShortcutActions {
  palette: () => void;
  sidebar: () => void;
  drawer: () => void;
  dock: () => void;
  tool: (index: number) => void;
}

// Cmd/Ctrl+K palette, +B sidebar, +J drawer, +Alt+B dock, +1..9 tools.
export function useWorkbenchShortcuts(actions: ShortcutActions): void {
  const latest = useRef(actions);
  latest.current = actions;
  useEffect(() => {
    const handle = (event: KeyboardEvent): void => {
      if (event.defaultPrevented || !(event.metaKey || event.ctrlKey) || event.shiftKey) return;
      if (event.target instanceof Element && event.target.closest('[aria-pressed="true"]')) return;
      const action = shortcutAction(event, latest.current);
      if (!action) return;
      event.preventDefault();
      action();
    };
    window.addEventListener('keydown', handle);
    return () => window.removeEventListener('keydown', handle);
  }, []);
}

function shortcutAction(event: KeyboardEvent, actions: ShortcutActions): (() => void) | null {
  if (event.altKey) return event.code === 'KeyB' ? actions.dock : null;
  if (event.code === 'KeyK') return actions.palette;
  if (event.code === 'KeyB') return actions.sidebar;
  if (event.code === 'KeyJ') return actions.drawer;
  const digit = /^Digit([1-9])$/.exec(event.code);
  return digit ? () => actions.tool(Number(digit[1]) - 1) : null;
}
