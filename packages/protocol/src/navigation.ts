import { z } from 'zod';

const modifiers = { alt: z.boolean(), control: z.boolean(), meta: z.boolean(), shift: z.boolean() };
export const keyboardShortcutSchema = z
  .object({
    kind: z.literal('keyboard'),
    code: z
      .string()
      .regex(
        /^(Key[A-Z]|Digit[0-9]|F([1-9]|1[0-9]|2[0-4])|Enter|Space|Arrow(Up|Down|Left|Right))$/,
      ),
    ...modifiers,
  })
  .strict()
  .refine(
    (shortcut) => shortcut.alt || shortcut.control || shortcut.meta || /^F\d+$/.test(shortcut.code),
    'Use Command, Control, or Alt with a key, or choose a function key.',
  )
  .refine(
    (shortcut) =>
      !((shortcut.control || shortcut.meta) && ['KeyQ', 'KeyW'].includes(shortcut.code)),
    'Choose another combination; this key is reserved by the application.',
  );
const mouseShortcutSchema = z
  .object({
    kind: z.literal('mouse'),
    button: z.union([z.literal(0), z.literal(1), z.literal(2)]),
    ...modifiers,
  })
  .strict()
  .refine(
    (shortcut) =>
      shortcut.button !== 0 || shortcut.alt || shortcut.control || shortcut.meta || shortcut.shift,
    'A left-click shortcut requires a modifier.',
  );
export const refreshKeyboardShortcutSchema = keyboardShortcutSchema
  .refine(
    (shortcut) =>
      !(
        (shortcut.control || shortcut.meta) &&
        [
          'KeyA',
          'KeyC',
          'KeyV',
          'KeyX',
          'KeyZ',
          'KeyY',
          'KeyF',
          'KeyH',
          'KeyM',
          'KeyN',
          'KeyO',
          'KeyP',
          'KeyS',
          'KeyI',
        ].includes(shortcut.code)
      ) && shortcut.code !== 'F12',
    'This shortcut conflicts with an application or editing command.',
  )
  .refine(
    // Connect.
    (shortcut) =>
      !((shortcut.control || shortcut.meta) && shortcut.shift && shortcut.code === 'KeyR'),
    'This shortcut conflicts with an application or editing command.',
  );
const sourceKeyboardShortcutSchema = keyboardShortcutSchema.refine(
  (shortcut) =>
    !((shortcut.control || shortcut.meta) && shortcut.code === 'KeyR') && shortcut.code !== 'F5',
  'Choose another combination; this key is reserved by the application.',
);
export const sourceShortcutSchema = z.union([mouseShortcutSchema, sourceKeyboardShortcutSchema]);
const argument = z
  .string()
  .max(1024)
  .refine((value) => !value.includes('\0'), 'Arguments cannot contain null characters.');
export const editorPreferencesSchema = z
  .object({
    kind: z.enum(['vscode', 'cursor', 'windsurf', 'custom']),
    executable: z
      .string()
      .max(4096)
      .refine((value) => !value.includes('\0')),
    arguments: z.array(argument).min(1).max(20),
  })
  .strict()
  .refine(
    (editor) => editor.kind !== 'custom' || editor.executable.trim().length > 0,
    'Choose an executable for the custom editor.',
  )
  .refine(
    (editor) => editor.arguments.some((value) => value.includes('{file}')),
    'Editor arguments must contain {file}.',
  );
export const navigationPreferencesSchema = z
  .object({
    version: z.literal(1),
    editor: editorPreferencesSchema,
    projectEditors: z
      .array(
        z.strictObject({
          workspaceId: z.string().min(1).max(256),
          editor: editorPreferencesSchema,
        }),
      )
      .max(32)
      .refine(
        (entries) => new Set(entries.map((entry) => entry.workspaceId)).size === entries.length,
        'Only one editor override is allowed per workspace.',
      )
      .optional(),
    sourceShortcut: sourceShortcutSchema,
    keyboardShortcut: sourceKeyboardShortcutSchema,
    refreshShortcut: refreshKeyboardShortcutSchema.optional(),
  })
  .strict()
  .refine(
    (preferences) =>
      !preferences.refreshShortcut ||
      (!shortcutsConflict(preferences.refreshShortcut, preferences.keyboardShortcut) &&
        !shortcutsConflict(preferences.refreshShortcut, preferences.sourceShortcut)),
    'Refresh conflicts with an open-source shortcut. Choose a different shortcut.',
  );
export const navigationSettingsStateSchema = z.object({
  preferences: navigationPreferencesSchema,
  defaults: navigationPreferencesSchema,
});
export type SourceShortcut = z.infer<typeof sourceShortcutSchema>;
export type KeyboardShortcut = z.infer<typeof keyboardShortcutSchema>;
export type EditorPreferences = z.infer<typeof editorPreferencesSchema>;
export type NavigationPreferences = z.infer<typeof navigationPreferencesSchema>;
export type NavigationSettingsState = z.infer<typeof navigationSettingsStateSchema>;

export function defaultNavigationPreferences(isMac: boolean): NavigationPreferences {
  return navigationPreferencesSchema.parse({
    version: 1,
    editor: { kind: 'vscode', executable: '', arguments: ['--goto', '{file}:{line}:{column}'] },
    // Command-click on macOS and Ctrl-click elsewhere, as in IDEs and browser DevTools.
    sourceShortcut: {
      kind: 'mouse',
      button: 0,
      alt: false,
      control: !isMac,
      meta: isMac,
      shift: false,
    },
    refreshShortcut: {
      kind: 'keyboard',
      code: 'KeyR',
      alt: false,
      control: !isMac,
      meta: isMac,
      shift: false,
    },
    keyboardShortcut: {
      kind: 'keyboard',
      code: 'Enter',
      alt: false,
      control: !isMac,
      meta: isMac,
      shift: true,
    },
  });
}

export interface ShortcutInput {
  kind: 'mouse' | 'keyboard';
  button?: number;
  code?: string;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
}

export function matchesSourceShortcut(shortcut: SourceShortcut, input: ShortcutInput): boolean {
  return (
    shortcut.kind === input.kind &&
    shortcut.alt === input.altKey &&
    shortcut.control === input.ctrlKey &&
    shortcut.meta === input.metaKey &&
    shortcut.shift === input.shiftKey &&
    (shortcut.kind === 'mouse' ? shortcut.button === input.button : shortcut.code === input.code)
  );
}

export function describeSourceShortcut(shortcut: SourceShortcut): string {
  const keys = [
    shortcut.meta ? 'Command' : '',
    shortcut.control ? 'Control' : '',
    shortcut.alt ? 'Alt' : '',
    shortcut.shift ? 'Shift' : '',
  ].filter(Boolean);
  const action =
    shortcut.kind === 'mouse'
      ? ['Left click', 'Middle click (scroll wheel)', 'Right click'][shortcut.button]
      : shortcut.code.replace(/^Key|^Digit/, '');
  return [...keys, action].join(' + ');
}

export function shortcutsConflict(a: SourceShortcut, b: SourceShortcut): boolean {
  return (
    a.kind === b.kind &&
    a.alt === b.alt &&
    a.control === b.control &&
    a.meta === b.meta &&
    a.shift === b.shift &&
    (a.kind === 'keyboard' && b.kind === 'keyboard'
      ? a.code === b.code
      : a.kind === 'mouse' && b.kind === 'mouse' && a.button === b.button)
  );
}
