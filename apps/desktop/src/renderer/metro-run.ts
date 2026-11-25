import type { AgentSnapshot, MetroServer } from '@bkb/protocol';
import { isRunning } from './metro-rows';
import type { AgentMetroAction } from './metro-rows';

// Forgets a saved endpoint and, when nothing runs on it, the project's reserved port.
async function forget(server: MetroServer): Promise<AgentSnapshot> {
  let latest: AgentSnapshot | undefined;
  if (server.saved && server.workspaceId)
    latest = await window.bkb.removeMetro(server.workspaceId, server.endpoint);
  if (server.reservedBy && !isRunning(server))
    latest = await window.bkb.releaseMetroPort(server.reservedBy);
  return latest ?? window.bkb.scanMetro();
}

// Sends one row action to the agent. Every action returns the new snapshot.
export function performMetroAction(
  server: MetroServer,
  action: AgentMetroAction['id'],
): Promise<AgentSnapshot> {
  const workspaceId = server.workspaceId ?? '';
  // A program that is not a Metro is stopped only under the PID the page showed.
  const occupant = !isRunning(server) ? server.occupant?.pid : undefined;
  switch (action) {
    case 'restart':
      return window.bkb.metroProcess(workspaceId, 'restart');
    case 'stop':
      return window.bkb.stopMetro(server.port, false, occupant);
    case 'force-stop':
      return window.bkb.stopMetro(server.port, true, occupant);
    case 'reconnect':
    case 'attach':
      return window.bkb.addMetro(workspaceId, server.endpoint);
    case 'forget':
      return forget(server);
    case 'move-port':
      return window.bkb.moveMetroPort(server.reservedBy ?? workspaceId);
  }
}
