import { useContext } from 'react';
import { useCopyText } from './use-copy-text';
import type { MetroServer } from '@bkb/protocol';
import { isAgentAction, metroActions, rowActions } from './metro-rows';
import type { AgentMetroAction, MetroAction } from './metro-rows';
import { ShowLogsContext } from './navigation';
import { ActionMenu } from './ui/ActionMenu';
import type { ActionMenuItem } from './ui/ActionMenu';
import { Button } from './ui/Button';
import { Icon } from './ui/Icon';
import { ActionGroup } from './ui/Layout';

type Choose = (server: MetroServer, action: AgentMetroAction) => void;

// One line under each menu item, so the menu says what an action does before it is chosen.
const ACTION_HINTS: Partial<Record<MetroAction['id'], string>> = {
  restart: 'Stop it and start it again.',
  reconnect: 'Try the saved address again.',
  attach: 'Use this running Metro for the project.',
  'move-port': 'Reserve another port for the project.',
  'copy-url': 'Copy its address.',
  'open-console': 'Show its output in Console.',
  forget: 'Drop the saved address and its reserved port.',
};

// Copy URL and Open in Console happen in the window; the rest go to the agent through `choose`.
function useRunAction(server: MetroServer, choose: Choose): (action: MetroAction) => void {
  const showLogs = useContext(ShowLogsContext);
  const copy = useCopyText();
  return (action) => {
    if (action.id === 'copy-url') copy(server.endpoint, 'the Metro URL');
    else if (action.id === 'open-console') showLogs('source:metro');
    else if (isAgentAction(action)) choose(server, action);
  };
}

function RowActions({
  server,
  busy,
  choose,
}: {
  server: MetroServer;
  busy: boolean;
  choose: Choose;
}): React.JSX.Element {
  const run = useRunAction(server, choose);
  const { primary, forceStop, menu } = rowActions(server);
  const items: ActionMenuItem[] = menu.map((action) => ({
    id: action.id,
    label: action.label,
    danger: action.danger,
    ...(ACTION_HINTS[action.id] ? { description: ACTION_HINTS[action.id] } : {}),
    separated: action.id === 'forget',
    disabled: (busy && action.id !== 'copy-url') || !!action.disabledReason,
    ...(action.disabledReason ? { disabledReason: action.disabledReason } : {}),
    onSelect: () => run(action),
  }));
  return (
    <ActionGroup aria-label={`Actions for the Metro on port ${server.port}`}>
      {forceStop && (
        <Button size="compact" variant="danger" onClick={() => run(forceStop)}>
          {forceStop.label}
        </Button>
      )}
      {primary && (
        <Button
          size="compact"
          variant={primary.danger ? 'danger' : 'secondary'}
          disabled={busy}
          title={`${primary.label} the Metro on port ${server.port}`}
          aria-label={`${primary.label} Metro on port ${server.port}`}
          onClick={() => run(primary)}
        >
          <Icon name={primary.id === 'stop' ? 'stop' : 'refresh'} size={16} />
          {primary.label}
        </Button>
      )}
      <ActionMenu
        label={`Actions for the Metro on port ${server.port}`}
        text="Actions"
        items={items}
      />
    </ActionGroup>
  );
}

// The actions of one Metro. A table row shows one icon action plus a menu; the detail pane shows
// every action as a labelled button (Copy and Open in Console have their own controls there).
export function MetroActions({
  server,
  placement,
  busy,
  choose,
}: {
  server: MetroServer;
  placement: 'row' | 'detail';
  busy: boolean;
  choose: Choose;
}): React.JSX.Element {
  if (placement === 'row') return <RowActions server={server} busy={busy} choose={choose} />;
  const actions = metroActions(server).filter(isAgentAction);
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
