import { useEffect, useRef, useState } from 'react';
import type { MouseEvent } from 'react';
import { Button } from './Button';
import { TextField } from './Fields';

export interface Command {
  id: string;
  label: string;
  hint?: string;
  run: () => void;
}

// A press on a modal dialog's backdrop reports the dialog itself, at a point outside its box.
function closeOnBackdropPress(close: () => void): (event: MouseEvent<HTMLDialogElement>) => void {
  return (event) => {
    const box = event.currentTarget.getBoundingClientRect();
    const outside =
      event.clientX < box.left ||
      event.clientX > box.right ||
      event.clientY < box.top ||
      event.clientY > box.bottom;
    if (event.target === event.currentTarget && outside) close();
  };
}

// Modal list of commands filtered by text. Escape closes and focus returns to the
// element that was focused before opening (native dialog behaviour).
export function CommandPalette({
  open,
  commands,
  close,
}: {
  open: boolean;
  commands: Command[];
  close: () => void;
}): React.JSX.Element {
  const dialog = useRef<HTMLDialogElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('');
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) {
      setQuery('');
      element.showModal();
    }
    if (!open && element.open) element.close();
  }, [open]);
  const matches = commands.filter((command) =>
    command.label.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const execute = (command: Command | undefined): void => {
    if (!command) return;
    close();
    command.run();
  };
  return (
    <dialog
      ref={dialog}
      className="ui-palette"
      aria-label="Command palette"
      onClose={close}
      onClick={closeOnBackdropPress(close)}
    >
      <TextField
        type="text"
        aria-label="Search commands"
        placeholder="Go to tool or run a command"
        value={query}
        autoFocus
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') execute(matches[0]);
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            list.current?.querySelector('button')?.focus();
          }
        }}
      />
      <div
        ref={list}
        className="ui-palette-list"
        role="group"
        aria-label="Commands"
        onKeyDown={(event) => {
          if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
          const buttons = Array.from(list.current?.querySelectorAll('button') ?? []);
          const index = buttons.indexOf(event.target as HTMLButtonElement);
          event.preventDefault();
          buttons[index + (event.key === 'ArrowDown' ? 1 : -1)]?.focus();
        }}
      >
        {matches.map((command) => (
          <Button key={command.id} variant="ghost" onClick={() => execute(command)}>
            <span>{command.label}</span>
            {command.hint && <kbd>{command.hint}</kbd>}
          </Button>
        ))}
        {!matches.length && <p className="ui-palette-empty">No matching command.</p>}
      </div>
    </dialog>
  );
}
