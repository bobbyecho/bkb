import { useElementInspector, useSourceBindings } from './use-inspector';
import { InspectionImage } from './InspectionImage';
import { sourceMouseMatches, sourceKeyMatches } from './source-input';
import { describeSourceShortcut } from '@bkb/protocol';
import { useEffect, useState } from 'react';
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
function SelectionDetails({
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
      <Button disabled={busy || selection.navigation.status !== 'available'} onClick={open}>
        Open in editor
      </Button>
      {selection.navigation.status === 'unavailable' && (
        <p role="status">{selection.navigation.reason}</p>
      )}
      <h3>Source metadata</h3>
      <p className="code path">
        {selection.source
          ? selection.source.file + ':' + selection.source.line + ':' + selection.source.column
          : 'Source unavailable. Enable the optional development JSX metadata plugin for application source locations.'}
      </p>
      <h3>Native view props</h3>
      <pre className="inspector-props">{JSON.stringify(selection.props, null, 2)}</pre>
      <p>
        The renderer may report a composite entry's native descendant props and source. Values are
        bounded and read-only; children, functions, accessors and sensitive values may be omitted or
        redacted.
      </p>
    </Stack>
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
    <div className="inspector-hierarchy">
      {selection.hierarchy.map((entry, index) => (
        <Button
          key={index}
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
      ))}
    </div>
  );
}
