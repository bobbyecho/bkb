import { useContext, useEffect, useState } from 'react';
import { NavigationContext } from './navigation';
import { connectFraction } from './connect-steps';
import type { ConnectView } from './connect-progress';
import { Button, IconButton } from './ui/Button';
import { Icon } from './ui/Icon';

// Ways forward from a failed connection. The buttons close the card so a click on a view that
// is already open still shows.
function FailedActions({
  retry,
  dismiss,
}: {
  retry: () => void;
  dismiss: () => void;
}): React.JSX.Element {
  const navigate = useContext(NavigationContext);
  const open = (view: 'console' | 'project-config'): void => {
    navigate(view);
    dismiss();
  };
  return (
    <div className="connect-card__actions">
      <Button size="compact" variant="info-solid" onClick={retry}>
        Retry
      </Button>
      <Button size="compact" onClick={() => open('console')}>
        Open Console
      </Button>
      <Button size="compact" onClick={() => open('project-config')}>
        Review config
      </Button>
    </div>
  );
}

// A failed command is shown as a short label over the command itself, which is long, has no
// natural line breaks and reads better as code than as a sentence.
function FailureMessage({ message }: { message: string }): React.JSX.Element {
  const failed = /^Command failed:\s*([\s\S]+)$/.exec(message);
  if (!failed) return <p className="connect-card__message">{message}</p>;
  return (
    <>
      <p className="connect-card__message">Command failed</p>
      <code className="connect-card__command">{failed[1]}</code>
    </>
  );
}

// Connect's progress, floated over the bottom of the device screen so the screen stays visible:
// the current stage, a progress bar, the build's latest line and a dot per stage. It turns
// green for a moment when the app connects, and red with a way forward when it cannot.
export function ConnectCard({
  view,
  retry,
}: {
  view: ConnectView;
  retry: () => void;
}): React.JSX.Element | null {
  const { phase, steps, detail, dismiss } = view;
  if (phase.kind === 'idle') return null;
  const active = steps.find((step) => step.state === 'active');
  const title =
    phase.kind === 'success'
      ? 'Connected'
      : phase.kind === 'failed'
        ? 'Could not connect'
        : (active?.title ?? 'Connecting…');
  return (
    <div className="connect-overlay" data-phase={phase.kind}>
      <div className="connect-card" data-phase={phase.kind} role="status" aria-live="polite">
        <div className="connect-card__head">
          <span className="connect-card__icon" aria-hidden="true">
            {phase.kind === 'running' ? (
              <span className="device-spinner" />
            ) : phase.kind === 'success' ? (
              '✓'
            ) : (
              '!'
            )}
          </span>
          <strong>{title}</strong>
          {phase.kind === 'running' && <Elapsed since={phase.since} />}
          {phase.kind === 'failed' && (
            <IconButton label="Dismiss" variant="ghost" size="compact" onClick={dismiss}>
              <Icon name="close" size={20} />
            </IconButton>
          )}
        </div>
        {phase.kind === 'failed' ? (
          <>
            <FailureMessage message={phase.message} />
            <FailedActions retry={retry} dismiss={dismiss} />
          </>
        ) : (
          <>
            <div className="connect-card__bar" aria-hidden="true">
              <span
                data-moving={phase.kind === 'running'}
                style={{
                  inlineSize: `${Math.round((phase.kind === 'success' ? 1 : connectFraction(steps)) * 100)}%`,
                }}
              />
            </div>
            {detail && <code className="connect-card__detail">{detail}</code>}
            <ol className="connect-card__steps" aria-label="Connection stages">
              {steps.map((step) => (
                <li key={step.label} data-state={phase.kind === 'success' ? 'done' : step.state}>
                  <span className="connect-card__dot" aria-hidden="true" />
                  <span className="connect-card__label">{step.label}</span>
                </li>
              ))}
            </ol>
          </>
        )}
      </div>
    </div>
  );
}

function Elapsed({ since }: { since: number }): React.JSX.Element {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return (
    <span className="connect-card__time">{Math.max(0, Math.round((now - since) / 1000))}s</span>
  );
}
