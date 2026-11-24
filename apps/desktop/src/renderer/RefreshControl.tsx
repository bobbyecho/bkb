import { useCallback, useEffect, useRef, useState } from 'react';
import type { AgentSnapshot } from '@bkb/protocol';
import { Button } from './ui/Button';
import { Icon } from './ui/Icon';
import { refreshSelection } from './refresh-selection';
import { operationError } from './use-agent';
export function useRefresh({
  snapshot,
  workspaceId,
  targetId,
  endpoint,
}: {
  snapshot: AgentSnapshot | undefined;
  workspaceId: string;
  targetId: string;
  endpoint: string;
}) {
  const selection = snapshot
    ? refreshSelection(snapshot, workspaceId, targetId, endpoint)
    : { label: 'Connect a project to Refresh.' };
  const key = JSON.stringify(selection.request ?? [workspaceId, targetId, endpoint]);
  const context = useRef(key);
  context.current = key;
  const inFlight = useRef(false);
  const [state, setState] = useState({ key, pending: false, message: '', error: false });
  const refresh = useCallback(async (): Promise<void> => {
    if (!selection.request || inFlight.current) return;
    inFlight.current = true;
    setState({ key, pending: true, message: 'Sending Refresh…', error: false });
    try {
      await window.bkb.refresh(selection.request);
      if (context.current === key)
        setState({
          key,
          pending: false,
          message:
            selection.request.scope === 'metro'
              ? 'Broadcast sent. Client reload completion is unconfirmed.'
              : 'Refresh requested. Select the replacement runtime.',
          error: false,
        });
    } catch (error) {
      if (context.current === key)
        setState({ key, pending: false, message: operationError(error), error: true });
    } finally {
      inFlight.current = false;
    }
  }, [key, selection.request]);
  useEffect(
    () =>
      window.bkb.onRefreshShortcut(() => {
        void refresh();
      }),
    [refresh],
  );
  const current = state.key === key ? state : undefined;
  return {
    refresh,
    disabled: !selection.request || inFlight.current,
    pending: current?.pending ?? false,
    message: current?.message || selection.label,
    active: !!current?.message,
    error: current?.error ?? false,
    label: selection.label,
  };
}
type RefreshState = ReturnType<typeof useRefresh>;
export function RefreshControl({ state }: { state: RefreshState }): React.JSX.Element {
  return (
    <Button
      size="compact"
      variant="info-solid"
      className="reload-button"
      disabled={state.disabled}
      onClick={() => {
        void state.refresh();
      }}
      title={state.label}
      aria-label="Reload"
      aria-describedby="refresh-status"
    >
      <Icon name="refresh" size={16} />
      <span className="reload-button__label">{state.pending ? 'Reloading…' : 'Reload'}</span>
    </Button>
  );
}
export function RefreshStatus({ state }: { state: RefreshState }): React.JSX.Element {
  return (
    <p
      id="refresh-status"
      className={state.active ? 'refresh-status' : 'visually-hidden'}
      role={state.error ? 'alert' : 'status'}
    >
      {state.message}
    </p>
  );
}
