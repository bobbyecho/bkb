import { useEffect, useState } from 'react';
import type { AgentSnapshot } from '@bkb/protocol';
import { Button } from './ui/Button';
import { EmptyState } from './ui/EmptyState';
import { Icon } from './ui/Icon';
import { Disclosure } from './ui/Layout';
import { operationError } from './use-agent';

type StoppedDetails = { exitCode: number | null; log: string };

// A plug pulled from its socket: the agent's connection is gone. The only illustration in BKB
// (owner request, 2026-12-07); it uses the icon stroke and the text colours, the gap in danger.
function UnpluggedArt(): React.JSX.Element {
  return (
    <svg
      className="agent-stopped__art"
      width="160"
      height="96"
      viewBox="0 0 160 96"
      aria-hidden="true"
      focusable="false"
    >
      <g fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <path d="M8 48h40M124 48h28" />
        <rect x="48" y="36" width="24" height="24" rx="4" />
        <path d="M72 42h10M72 54h10" />
        <rect x="98" y="32" width="26" height="32" rx="4" />
        <path d="M104 42h6M104 54h6" />
      </g>
      <path
        className="agent-stopped__gap"
        d="M86 34l-2-6M90 32v-6M94 34l2-6M86 62l-2 6M90 64v6M94 62l2 6"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function detailsText(details: StoppedDetails): string {
  const code = details.exitCode === null ? 'unknown' : String(details.exitCode);
  const log = details.log.trim();
  return (
    'Exit code: ' + code + (log ? '\n\n' + log : '\n\nThe agent printed nothing before it stopped.')
  );
}

// Shown when the local agent stopped: what happened, Restart, and its exit code and last output.
export function AgentStopped({
  run,
}: {
  run: (operation: () => Promise<AgentSnapshot | null>) => Promise<void>;
}): React.JSX.Element {
  const [details, setDetails] = useState<StoppedDetails | null>(null);
  const [restarting, setRestarting] = useState(false);
  const [failure, setFailure] = useState('');
  useEffect(() => {
    void window.bkb.agentStopped().then(setDetails, () => undefined);
  }, []);
  const restart = async (): Promise<void> => {
    setRestarting(true);
    setFailure('');
    try {
      // Called directly, not through `run`, so a failed restart shows its reason here.
      const snapshot = await window.bkb.restartAgent();
      await run(() => Promise.resolve(snapshot));
    } catch (error) {
      setFailure(operationError(error));
    } finally {
      setRestarting(false);
    }
  };
  return (
    <EmptyState
      art={<UnpluggedArt />}
      role="alert"
      title="The agent stopped"
      actions={
        <Button variant="primary" disabled={restarting} onClick={() => void restart()}>
          <Icon name="refresh" />
          {restarting ? 'Restarting…' : 'Restart agent'}
        </Button>
      }
    >
      <p>BKB’s local agent talks to your apps, devices and Metro, and it is not running.</p>
      <p>Restart it to carry on. Your projects and settings are kept.</p>
      {failure && <p className="agent-stopped__failure">{failure}</p>}
      {details && (
        <Disclosure label="Details">
          <pre className="agent-stopped__log">{detailsText(details)}</pre>
        </Disclosure>
      )}
    </EmptyState>
  );
}
