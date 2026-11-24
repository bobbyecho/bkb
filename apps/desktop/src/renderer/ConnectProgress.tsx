import type { ConnectStep } from './connect-progress';

// The stages of Connect, laid over the device screen while they run.
export function ConnectProgress({ steps }: { steps: ConnectStep[] }): React.JSX.Element {
  return (
    <ol className="connect-progress" aria-label="Connecting" role="status">
      {steps.map((step) => (
        <li key={step.label} data-state={step.state}>
          <span className="connect-progress__mark" aria-hidden="true">
            {step.state === 'done' ? (
              '✓'
            ) : step.state === 'active' ? (
              <span className="device-spinner" />
            ) : (
              ''
            )}
          </span>
          {step.label}
        </li>
      ))}
    </ol>
  );
}
