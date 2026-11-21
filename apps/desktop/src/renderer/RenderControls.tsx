import type { Target, RenderSession } from '@bkb/protocol';
import type { useRenders } from './use-renders';
import { Button } from './ui/Button';
import { Field, SelectField } from './ui/Fields';
import { ActionGroup, PanelHeader, PanelSection, Disclosure, FieldGrid } from './ui/Layout';
type Controller = ReturnType<typeof useRenders>;
export function RenderControls({
  target,
  session,
  controller,
  clear,
}: {
  target: Target | undefined;
  session: RenderSession | undefined;
  controller: Controller;
  clear: () => void;
}): React.JSX.Element {
  const tracking = session?.state.status === 'tracking',
    available = target?.status === 'connected' && !!session;
  return (
    <>
      <PanelHeader>
        <div>
          <h1>Re-renders</h1>
          <p>Committed component updates in the selected app runtime</p>
        </div>
        <ActionGroup>
          <Button
            disabled={!available || controller.busy}
            onClick={() => {
              void controller.operate(tracking ? 'stop' : 'start');
            }}
          >
            {controller.busy ? 'Working…' : tracking ? 'Stop tracking' : 'Start tracking'}
          </Button>
          <Button
            disabled={!available || !tracking || controller.busy}
            onClick={() => {
              void controller.operate('reset');
            }}
          >
            Reset baseline
          </Button>
          <Button variant="danger" disabled={!session || controller.busy} onClick={clear}>
            Clear history
          </Button>
        </ActionGroup>
      </PanelHeader>
      <PanelSection>
        {controller.error && <p role="alert">{controller.error}</p>}
        <p role="status">
          {!target
            ? 'Select one app / runtime. All-runtime views are reserved for logs.'
            : !session
              ? 'Register @bkb/sdk/renders with the paired logger to enable tracking.'
              : target.status !== 'connected'
                ? 'Runtime disconnected. Retained history is read-only.'
                : session.state.reason}
        </p>
        {session && <HistoryLimits />}
        <Disclosure label="On-device highlights">
          <HighlightSettings
            controller={controller}
            disabled={!available || !tracking || controller.busy}
            bound={!!target?.binding && target.binding.deviceId === target.deviceId}
          />
          <p>
            Requires the optional SDK overlay host. Highlighting uses the exact authenticated app
            runtime. Reduced motion forces non-flashing outlines.
          </p>
          {session?.state.overlay && (
            <p role="status">
              Last acknowledgement: {session.state.overlay.effectiveMode}; host{' '}
              {session.state.overlay.hostReady ? 'ready' : 'not mounted'}.
            </p>
          )}
        </Disclosure>
      </PanelSection>
    </>
  );
}
function HistoryLimits(): React.JSX.Element {
  return (
    <Disclosure label="Count and history limits">
      <p>
        Counts are cumulative since the baseline. History is temporary: up to 512 instances and 20
        commits per instance, subject to event retention. Clear history keeps the baseline counts;
        reset starts new counts.
      </p>
    </Disclosure>
  );
}
function HighlightSettings({
  controller,
  disabled,
  bound,
}: {
  controller: Controller;
  disabled: boolean;
  bound: boolean;
}): React.JSX.Element {
  const { highlight, setHighlight } = controller;
  return (
    <>
      <FieldGrid>
        <HighlightMode controller={controller} disabled={disabled} bound={bound} />
        <Field>
          Flash hold
          <SelectField
            aria-label="Flash hold"
            value={highlight.holdMs}
            disabled={disabled}
            onChange={(event) => setHighlight({ ...highlight, holdMs: Number(event.target.value) })}
          >
            {[350, 500, 1000, 2000].map((value) => (
              <option key={value} value={value}>
                {value} ms
              </option>
            ))}
          </SelectField>
        </Field>
        <Field>
          Highlight intensity
          <SelectField
            aria-label="Highlight intensity"
            value={highlight.intensity}
            disabled={disabled}
            onChange={(event) =>
              setHighlight({ ...highlight, intensity: Number(event.target.value) })
            }
          >
            {[0.25, 0.5, 0.75, 1].map((value) => (
              <option key={value} value={value}>
                {value * 100}%
              </option>
            ))}
          </SelectField>
        </Field>
      </FieldGrid>
      <ActionGroup>
        <Button
          disabled={disabled || (!bound && highlight.mode !== 'off')}
          onClick={() => {
            void controller.operate('highlight');
          }}
        >
          Apply highlights
        </Button>
      </ActionGroup>
      {!bound && (
        <p>
          Verify device binding in Preview before enabling on-device highlights. Tracking counts
          does not require device binding.
        </p>
      )}
    </>
  );
}

function HighlightMode({
  controller,
  disabled,
  bound,
}: {
  controller: Controller;
  disabled: boolean;
  bound: boolean;
}): React.JSX.Element {
  const { highlight, setHighlight } = controller;
  return (
    <Field>
      Highlight mode
      <SelectField
        aria-label="Highlight mode"
        value={highlight.mode}
        disabled={disabled}
        onChange={(event) => {
          const mode = event.target.value;
          if (mode === 'off' || mode === 'outline' || mode === 'flash')
            setHighlight({ ...highlight, mode });
        }}
      >
        <option value="off">Off</option>
        <option value="outline" disabled={!bound}>
          Outline
        </option>
        <option value="flash" disabled={!bound}>
          Flash
        </option>
      </SelectField>
    </Field>
  );
}
