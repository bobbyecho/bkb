import type { AgentSnapshot, MetroServer } from '@bkb/protocol';
import type { AgentMetroAction } from './metro-rows';

// Sends one row action to the agent. Every action returns the new snapshot.
export function performMetroAction(
  server: MetroServer,
  action: AgentMetroAction['id'],
): Promise<AgentSnapshot> {
  const workspaceId = server.workspaceId ?? '';
  switch (action) {
    case 'restart':
      return window.bkb.metroProcess(workspaceId, 'restart');
    case 'stop':
      return window.bkb.stopMetro(server.port, false);
    case 'force-stop':
      return window.bkb.stopMetro(server.port, true);
    case 'reconnect':
    case 'attach':
      return window.bkb.addMetro(workspaceId, server.endpoint);
    case 'forget':
      return window.bkb.removeMetro(workspaceId, server.endpoint);
    case 'move-port':
      return window.bkb.moveMetroPort(server.reservedBy ?? workspaceId);
  }
}
