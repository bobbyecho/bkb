import { Button } from './ui/Button';
import { ActionGroup } from './ui/Layout';
import type { MetroServer } from '@bkb/protocol';
import { metroActions } from './metro-rows';
import type { MetroAction } from './metro-rows';

// The buttons for one Metro. A row shows the quick ones; the detail pane shows all of them.
export function MetroActions({
  server,
  placement,
  busy,
  choose,
}: {
  server: MetroServer;
  placement: 'row' | 'detail';
  busy: boolean;
  choose: (server: MetroServer, action: MetroAction) => void;
}): React.JSX.Element {
  const actions = metroActions(server).filter((action) => placement === 'detail' || action.inRow);
  return (
    <ActionGroup aria-label={`Actions for the Metro on port ${server.port}`}>
      {actions.map((action) => (
        <Button
          key={action.id}
          size="compact"
          variant={action.danger ? 'danger' : 'secondary'}
          disabled={busy || !!action.disabledReason}
          title={action.disabledReason}
          aria-label={`${action.label}, port ${server.port}`}
          onClick={() => choose(server, action)}
        >
          {action.label}
        </Button>
      ))}
    </ActionGroup>
  );
}
