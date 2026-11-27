import { expect, it } from 'vitest';
import { shortcutAction } from '../apps/desktop/src/renderer/workbench-shortcut-map';
import type { ShortcutActions } from '../apps/desktop/src/renderer/workbench-shortcut-map';

const actions: ShortcutActions = {
  sidebar: () => undefined,
  dock: () => undefined,
  tool: () => undefined,
};
const press = (code: string, altKey = false) => shortcutAction({ code, altKey }, actions);

it('maps Cmd+P to the device panel toggle and Cmd+B to the sidebar', () => {
  expect(press('KeyP')).toBe(actions.dock);
  expect(press('KeyB')).toBe(actions.sidebar);
});

it('no longer handles Alt+Cmd+B or the bracket shortcuts', () => {
  expect(press('KeyB', true)).toBeNull();
  expect(press('KeyP', true)).toBeNull();
  expect(press('BracketLeft')).toBeNull();
  expect(press('BracketRight')).toBeNull();
});

it('keeps Cmd+1..9 for the tools', () => {
  expect(press('Digit3')).toBeTypeOf('function');
  expect(press('Digit0')).toBeNull();
});
