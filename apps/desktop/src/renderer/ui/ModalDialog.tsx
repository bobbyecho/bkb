import { useEffect, useId, useRef } from 'react';
import type { ReactNode } from 'react';

// A modal on the native <dialog>: Escape closes it, Tab stays inside and focus returns to the
// control that opened it. `onClose` runs when the user dismisses it; closing it by `open` does
// not call it.
export function ModalDialog({
  open,
  title,
  wide = false,
  guarded = false,
  children,
  onClose,
}: {
  open: boolean;
  title: ReactNode;
  // A large sheet for editors, instead of a small question.
  wide?: boolean;
  // Escape asks `onClose` instead of closing, for a dialog that may hold unsaved work.
  guarded?: boolean;
  children: ReactNode;
  onClose: () => void;
}): React.JSX.Element {
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<Element | null>(null);
  const closedByProp = useRef(false);
  const titleId = useId();
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) {
      opener.current = document.activeElement;
      element.showModal();
    }
    if (!open && element.open) {
      closedByProp.current = true;
      element.close();
      if (opener.current instanceof HTMLElement && opener.current.isConnected)
        opener.current.focus();
    }
  }, [open]);
  return (
    <dialog
      ref={dialog}
      className={wide ? 'ui-dialog ui-dialog--wide' : 'ui-dialog'}
      aria-labelledby={titleId}
      onCancel={(event) => {
        if (!guarded) return;
        event.preventDefault();
        onClose();
      }}
      onClose={() => {
        if (closedByProp.current) closedByProp.current = false;
        else onClose();
      }}
    >
      <h2 id={titleId}>{title}</h2>
      {children}
    </dialog>
  );
}
