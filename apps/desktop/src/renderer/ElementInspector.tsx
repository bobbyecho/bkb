import { useElementInspector, useSourceBindings } from './use-inspector';
import { InspectionImage } from './InspectionImage';
import { sourceMouseMatches, sourceKeyMatches } from './source-input';
import { describeSourceShortcut } from '@bkb/protocol';
import { useContext, useEffect, useState } from 'react';
import { NavigationContext, ShowLogsContext } from './navigation';
import type {
  PreviewRequest,
  InspectionFrame,
  InspectorResult,
  NavigationPreferences,
} from '@bkb/protocol';
import { Button } from './ui/Button';
import { InfoPopover } from './ui/InfoPopover';
import { ActionGroup, PanelSection, Stack } from './ui/Layout';
export function ElementInspector({
  request,
  close,
}: {
  request: PreviewRequest;
  close: () => void;
}): React.JSX.Element {
  const { frame, selection, point, error, busy, capture, inspect, openSelected } =
    useElementInspector(request);
  const expired = useInspectionExpiry(frame);
  const bindings = useSourceBindings();
  return (
    <PanelSection aria-label="Element inspector">
      <ActionGroup>
        <Button onClick={close}>Exit inspect mode</Button>
        <Button
          variant="primary"
          disabled={busy}
          onClick={() => {
            void capture();
          }}
        >
          Capture inspection frame
        </Button>
        <InfoPopover title="Inspector shortcuts" label="Shortcuts">
          {bindings.preferences && (
            <p>
              {describeSourceShortcut(bindings.preferences.sourceShortcut)} opens source. Keyboard
              alternative: {describeSourceShortcut(bindings.preferences.keyboardShortcut)}. Enter or
              Space inspects the image center.
            </p>
          )}
          <p>
            Frames expire after 15 seconds; component details are read live. Capture again after
            scrolling or app updates.
          </p>
        </InfoPopover>
      </ActionGroup>
      <p role="status">
        {busy ? 'Inspecting the selected runtime…' : 'Capture a frame, then click a component.'}
      </p>
      {error && <p role="alert">{error}</p>}
      {bindings.error && <p role="alert">{bindings.error}</p>}
      {expired && <p role="status">Inspection frame expired. Capture a new frame.</p>}
      <div className="inspector-content">
        {frame && (
          <InspectionImage
            frame={frame}
            busy={busy || expired}
            preferences={bindings.preferences}
            point={point}
            inspect={(next, open) => {
              void inspect(next, undefined, open);
            }}
          />
        )}
        {selection && (
          <SelectionDetails
            selection={selection}
            busy={busy || expired}
            preferences={bindings.preferences}
            open={() => {
              void openSelected();
            }}
            choose={(index, open) => {
              if (point) void inspect(point, index, open);
            }}
          />
        )}
      </div>
    </PanelSection>
  );
}
export function SelectionDetails({
  selection,
  busy,
  choose,
  preferences,
  open,
}: {
  selection: InspectorResult;
  busy: boolean;
  choose: (index: number, open?: boolean) => void;
  preferences: NavigationPreferences | undefined;
  open: () => void;
}): React.JSX.Element {
  const navigate = useContext(NavigationContext);
  const showLogs = useContext(ShowLogsContext);
  const file = selection.source?.file.split('/').at(-1);
  return (
    <Stack
      aria-label="Selected component details"
      onKeyDown={(event) => {
        if (!busy && sourceKeyMatches(preferences, event)) {
          event.preventDefault();
          open();
        }
      }}
    >
      <h2>Component hierarchy</h2>
      <InspectorHierarchy
        selection={selection}
        busy={busy}
        choose={choose}
        preferences={preferences}
      />
      <ActionGroup>
        <Button disabled={busy || selection.navigation.status !== 'available'} onClick={open}>
          Open in editor
        </Button>
        {file && <Button onClick={() => showLogs('file:' + file)}>Search logs for {file}</Button>}
        <Button onClick={() => navigate('renders')}>Re-renders</Button>
      </ActionGroup>
      {selection.navigation.status === 'unavailable' && (
        <p role="status">{selection.navigation.reason}</p>
      )}
      <p className="code path">
        {selection.source
          ? selection.source.file + ':' + selection.source.line + ':' + selection.source.column
          : 'Source unavailable for this component.'}
      </p>
      <h3>Props</h3>
      <PropRows props={selection.props} />
    </Stack>
  );
}

function PropRows({ props }: { props: unknown }): React.JSX.Element {
  const entries =
    props && typeof props === 'object' && !Array.isArray(props)
      ? Object.entries(props as Record<string, unknown>)
      : [];
  if (!entries.length) return <p>No readable props.</p>;
  return (
    <dl className="inspector-props">
      {entries.map(([key, value]) => (
        <div key={key}>
          <dt>{key}</dt>
          <dd className="code">{JSON.stringify(value, null, 1)?.replace(/\n\s*/g, ' ')}</dd>
        </div>
      ))}
    </dl>
  );
}

function useInspectionExpiry(frame: InspectionFrame | undefined): boolean {
  const [expired, setExpired] = useState(false);
  useEffect(() => {
    setExpired(false);
    if (!frame) return;
    const timer = setTimeout(() => setExpired(true), Math.max(0, frame.expiresAt - Date.now()));
    return () => clearTimeout(timer);
  }, [frame]);
  return expired;
}

const HOST_VIEW = /^(RCT|Android|UI|View$|Text$)/;

function InspectorHierarchy({
  selection,
  busy,
  choose,
  preferences,
}: {
  selection: InspectorResult;
  busy: boolean;
  choose: (index: number, open?: boolean) => void;
  preferences: NavigationPreferences | undefined;
}): React.JSX.Element {
  return (
    <ol className="inspector-hierarchy" aria-label="Component ancestry">
      {selection.hierarchy.map((entry, index) => (
        <li key={index} style={{ paddingInlineStart: `calc(${index} * var(--space-3))` }}>
          <Button
            variant="ghost"
            size="compact"
            data-host={HOST_VIEW.test(entry.name) || undefined}
            aria-pressed={index === selection.selectedIndex}
            disabled={busy}
            onClick={(event) => {
              const matched = sourceMouseMatches(preferences, event);
              if (matched) event.preventDefault();
              choose(index, matched);
            }}
            onAuxClick={(event) => {
              if (sourceMouseMatches(preferences, event)) {
                event.preventDefault();
                choose(index, true);
              }
            }}
            onMouseDown={(event) => {
              if (sourceMouseMatches(preferences, event)) event.preventDefault();
            }}
          >
            {entry.name}
          </Button>
          {entry.source && (
            <span className="code path">
              {entry.source.file.split('/').at(-1)}:{entry.source.line}
            </span>
          )}
        </li>
      ))}
    </ol>
  );
}
