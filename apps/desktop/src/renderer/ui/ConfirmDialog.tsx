import type { ReactNode } from 'react';
import { Button } from './Button';
import { ActionGroup } from './Layout';
import { ModalDialog } from './ModalDialog';

// A modal question with two answers: Escape cancels, and Cancel has initial focus, so Enter
// never confirms a destructive action by accident.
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
  return (
    <ModalDialog open={open} title={title} onClose={onCancel}>
      <div className="ui-dialog__body">{children}</div>
      <ActionGroup className="ui-dialog__actions">
        <Button size="default" autoFocus onClick={onCancel}>
          Cancel
        </Button>
        <Button variant="destructive" onClick={onConfirm}>
          {confirmLabel}
        </Button>
      </ActionGroup>
    </ModalDialog>
  );
}
