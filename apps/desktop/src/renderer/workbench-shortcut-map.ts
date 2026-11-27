// Which action a Cmd/Ctrl shortcut triggers: B sidebar, P device panel, Shift+R Connect, 1..9 tools.
export interface ShortcutActions {
  sidebar: () => void;
  dock: () => void;
  connect: () => void;
  tool: (index: number) => void;
}

export function shortcutAction(
  event: { code: string; altKey: boolean; shiftKey: boolean },
  actions: ShortcutActions,
): (() => void) | null {
  if (event.altKey) return null;
  if (event.shiftKey) return event.code === 'KeyR' ? actions.connect : null;
  if (event.code === 'KeyB') return actions.sidebar;
  if (event.code === 'KeyP') return actions.dock;
  const digit = /^Digit([1-9])$/.exec(event.code);
  return digit ? () => actions.tool(Number(digit[1]) - 1) : null;
}
