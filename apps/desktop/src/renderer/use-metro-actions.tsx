import { useState } from 'react';
import type { AgentSnapshot, MetroServer } from '@bkb/protocol';
import type { AgentMetroAction } from './metro-rows';
import { performMetroAction } from './metro-run';
import { operationError } from './use-agent';
import { ConfirmDialog } from './ui/ConfirmDialog';

type Run = (operation: () => Promise<AgentSnapshot | null>) => Promise<void>;

export interface MetroController {
  scanning: boolean;
  scan: () => Promise<void>;
  // Saves a Metro endpoint for a project, then looks at the ports so its row shows whether that
  // Metro answers. A failed attach keeps its error on screen: the scan would clear it.
  attach: (workspaceId: string, endpoint: string) => Promise<void>;
  // Runs an action now, or asks first when it stops a Metro BKB did not start.
  choose: (server: MetroServer, action: AgentMetroAction) => void;
  // The confirmation dialog; render it once, anywhere in the shell.
  dialog: React.JSX.Element;
}

// Owns scanning and the confirm-then-act flow, so the Metro page and the command palette stop
// a Metro the same way. Each action is followed by a scan: there is no background polling.
export function useMetroActions(run: Run, report: (message: string) => void): MetroController {
  const [scanning, setScanning] = useState(false);
  const [pending, setPending] = useState<{ server: MetroServer; action: AgentMetroAction }>();
  const scan = async (): Promise<void> => {
    setScanning(true);
    await run(() => window.bkb.scanMetro());
    setScanning(false);
  };
  const attach = async (workspaceId: string, endpoint: string): Promise<void> => {
    let failure: unknown;
    await run(() =>
      window.bkb.addMetro(workspaceId, endpoint).catch((error: unknown) => {
        failure = error;
        return null;
      }),
    );
    await scan();
    if (failure) report(operationError(failure));
  };
  const perform = async (server: MetroServer, action: AgentMetroAction): Promise<void> => {
    setPending(undefined);
    await run(() => performMetroAction(server, action.id));
    await scan();
  };
  const choose = (server: MetroServer, action: AgentMetroAction): void => {
    if (action.confirm) setPending({ server, action });
    else void perform(server, action);
  };
  const confirm = pending?.action.confirm;
  const dialog = (
    <ConfirmDialog
      open={!!pending}
      title={confirm?.title ?? ''}
      confirmLabel={confirm?.confirmLabel ?? 'Confirm'}
      onConfirm={() => pending && void perform(pending.server, pending.action)}
      onCancel={() => setPending(undefined)}
    >
      <p>{confirm?.body}</p>
      {pending?.server.command && <code className="path">{pending.server.command}</code>}
    </ConfirmDialog>
  );
  return { scanning, scan, attach, choose, dialog };
}
