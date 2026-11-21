import { useEffect, useId, useRef, useState } from 'react';
import { refreshKeyboardShortcutSchema, sourceShortcutSchema } from '@bkb/protocol';
import type { SourceShortcut, ShortcutInput } from '@bkb/protocol';
import { operationError } from './use-agent';

function parseShortcut(input: ShortcutInput, keyboardOnly: boolean, allowRefresh: boolean) {
  const modifiers = {
    alt: input.altKey,
    control: input.ctrlKey,
    meta: input.metaKey,
    shift: input.shiftKey,
  };
  const shortcut =
    input.kind === 'keyboard'
      ? { kind: 'keyboard', code: input.code, ...modifiers }
      : { kind: 'mouse', button: input.button, ...modifiers };
  return (
    keyboardOnly && allowRefresh ? refreshKeyboardShortcutSchema : sourceShortcutSchema
  ).safeParse(shortcut);
}

export function useShortcutRecording(
  keyboardOnly: boolean,
  change: (shortcut: SourceShortcut) => void,
  allowRefresh = false,
) {
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState('');
  const owner = useId();
  const generation = useRef(0);
  useEffect(() => {
    const release = (): void => {
      generation.current++;
      setRecording(false);
      void window.bkb.setShortcutCapture(owner, false).catch(() => undefined);
    };
    window.addEventListener('blur', release);
    return () => {
      generation.current++;
      window.removeEventListener('blur', release);
      void window.bkb.setShortcutCapture(owner, false).catch(() => undefined);
    };
  }, [owner]);
  function cancel(): void {
    generation.current++;
    setRecording(false);
    setError('');
    void window.bkb
      .setShortcutCapture(owner, false)
      .catch((failure: unknown) => setError(operationError(failure)));
  }
  async function start(): Promise<void> {
    const requested = ++generation.current;
    try {
      await window.bkb.setShortcutCapture(owner, true);
      if (generation.current !== requested) {
        await window.bkb.setShortcutCapture(owner, false);
        return;
      }
      setRecording(true);
      setError('');
    } catch (failure) {
      setError(operationError(failure));
    }
  }
  function record(input: ShortcutInput): void {
    const parsed = parseShortcut(input, keyboardOnly, allowRefresh);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Choose another shortcut.');
      return;
    }
    change(parsed.data);
    cancel();
    setError('');
  }
  return { recording, error, cancel, start, record };
}
