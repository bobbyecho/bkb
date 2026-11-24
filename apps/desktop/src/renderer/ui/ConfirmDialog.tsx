import { useEffect, useId, useRef } from 'react';
import type { ReactNode } from 'react';
import { Button } from './Button';
import { ActionGroup } from './Layout';

// A modal question with two answers, on the native <dialog>: Escape cancels, Tab stays inside
// and focus returns to the control that opened it. Cancel has initial focus, so Enter never
// confirms a destructive action by accident.
export function ConfirmDialog({
  open,
  title,
  confirmLabel,
  children,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  confirmLabel: string;
  children: ReactNode;
  onConfirm: () => void;
  onCancel: () => void;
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
      className="ui-dialog"
      aria-labelledby={titleId}
      onClose={() => {
        if (closedByProp.current) closedByProp.current = false;
        else onCancel();
      }}
    >
      <h2 id={titleId}>{title}</h2>
      <div className="ui-dialog__body">{children}</div>
      <ActionGroup className="ui-dialog__actions">
        <Button size="default" autoFocus onClick={onCancel}>
          Cancel
        </Button>
        <Button variant="destructive" onClick={onConfirm}>
          {confirmLabel}
        </Button>
      </ActionGroup>
    </dialog>
  );
}
