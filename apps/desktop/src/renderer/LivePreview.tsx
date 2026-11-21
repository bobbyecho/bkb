import { useEffect, useRef, useState } from 'react';
import type { PointerEvent, ReactNode, RefObject } from 'react';
import type { LiveFrame, LiveHover, LiveStart, PreviewRequest } from '@bkb/protocol';
import { Button } from './ui/Button';
import { InfoPopover } from './ui/InfoPopover';
import { ActionGroup, PanelSection } from './ui/Layout';
import { useLiveInspector } from './use-live-inspector';
import { useSourceBindings } from './use-inspector';
import { sourceMouseMatches } from './source-input';
import { SelectionDetails } from './ElementInspector';
import { operationError } from './use-agent';

const FRAME_INTERVAL_MS = 33;
const FORWARDED_KEYS = new Set([
  'Backspace',
  'Enter',
  'Tab',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Delete',
]);

// Live emulator mirror with Interact and Inspect modes. Devices without a live backend
// render the screenshot preview passed as fallback.
export function LivePreview({
  request,
  name,
  fallback,
}: {
  request: PreviewRequest;
  name: string;
  fallback: ReactNode;
}): React.JSX.Element {
  const [scope] = useState(request);
  const [start, setStart] = useState<LiveStart | { error: string }>();
  useEffect(() => {
    let active = true;
    const width = Math.min(1080, Math.round(400 * window.devicePixelRatio));
    window.bkb
      .startLive(scope, width)
      .then((result) => active && setStart(result))
      .catch((failure: unknown) => active && setStart({ error: operationError(failure) }));
    return () => {
      active = false;
      void window.bkb.stopLive().catch(() => undefined);
    };
  }, [scope]);
  if (!start) return <p role="status">Connecting to the emulator…</p>;
  if ('error' in start)
    return (
      <>
        {fallback}
        <p role="alert">{start.error}</p>
      </>
    );
  if (!start.available) return <>{fallback}</>;
  return <LiveScreen request={scope} name={name} />;
}

function LiveScreen({
  request,
  name,
}: {
  request: PreviewRequest;
  name: string;
}): React.JSX.Element {
  const [mode, setMode] = useState<'interact' | 'inspect'>('interact');
  const canvas = useRef<HTMLCanvasElement>(null);
  const inspector = useLiveInspector(request, mode === 'inspect');
  const bindings = useSourceBindings();
  const pointer = useLivePointer(canvas, mode, inspector, bindings.preferences);
  useLiveFrames(canvas);
  useEffect(() => {
    const toggle = (event: KeyboardEvent): void => {
      if ((event.metaKey || event.ctrlKey) && event.code === 'KeyI') {
        event.preventDefault();
        setMode((current) => (current === 'inspect' ? 'interact' : 'inspect'));
      } else if (event.key === 'Escape') setMode('interact');
    };
    window.addEventListener('keydown', toggle);
    return () => window.removeEventListener('keydown', toggle);
  }, []);
  return (
    <PanelSection aria-label="Live device">
      <ActionGroup>
        <Button
          aria-pressed={mode === 'inspect'}
          title="Inspect (⌘I). Escape returns to Interact."
          onClick={() => setMode(mode === 'inspect' ? 'interact' : 'inspect')}
        >
          Inspect
        </Button>
        <InfoPopover title="About live preview" label="About">
          <p>
            Live mirror of {name}. In Interact mode, clicks, drags and typing go to the device. In
            Inspect mode, hover outlines a component, click selects it and the source gesture opens
            it in your editor.
          </p>
        </InfoPopover>
      </ActionGroup>
      <p role="status">
        {mode === 'interact'
          ? 'Live · Interact'
          : inspector.ready
            ? 'Inspect · hover a component, click to select'
            : 'Preparing the inspector…'}
      </p>
      {inspector.error && <p role="alert">{inspector.error}</p>}
      <div className="live-screen" data-mode={mode}>
        <canvas ref={canvas} tabIndex={0} aria-label={`Live screen of ${name}`} {...pointer} />
        {mode === 'inspect' && inspector.hover && <InspectBox hover={inspector.hover} />}
      </div>
      {inspector.selection && (
        <SelectionDetails
          selection={inspector.selection}
          busy={inspector.busy}
          preferences={bindings.preferences}
          choose={(index, open) => {
            const last = pointer.lastPoint();
            if (last) void inspector.select(last, index, open);
          }}
          open={() => {
            const last = pointer.lastPoint();
            if (last) void inspector.select(last, inspector.selection?.selectedIndex, true);
          }}
        />
      )}
    </PanelSection>
  );
}

function InspectBox({ hover }: { hover: LiveHover }): React.JSX.Element {
  const { x, y, width, height } = hover.bounds;
  return (
    <div
      className="inspect-box"
      aria-hidden="true"
      style={{
        left: `${x * 100}%`,
        top: `${y * 100}%`,
        width: `${width * 100}%`,
        height: `${height * 100}%`,
      }}
    >
      <span>{hover.name}</span>
    </div>
  );
}

function useLiveFrames(canvas: RefObject<HTMLCanvasElement | null>): void {
  useEffect(() => {
    let active = true;
    let sequence = 0;
    let pending = false;
    let last = 0;
    let handle = 0;
    const tick = (now: number): void => {
      if (!active) return;
      if (!pending && now - last >= FRAME_INTERVAL_MS) {
        pending = true;
        last = now;
        void window.bkb
          .liveFrame(sequence)
          .then((frame) => {
            if (frame && canvas.current) sequence = draw(canvas.current, frame);
          })
          .catch(() => undefined)
          .finally(() => {
            pending = false;
          });
      }
      handle = requestAnimationFrame(tick);
    };
    handle = requestAnimationFrame(tick);
    return () => {
      active = false;
      cancelAnimationFrame(handle);
    };
  }, [canvas]);
}

function draw(canvas: HTMLCanvasElement, frame: LiveFrame): number {
  if (canvas.width !== frame.width || canvas.height !== frame.height) {
    canvas.width = frame.width;
    canvas.height = frame.height;
  }
  const pixels = new Uint8ClampedArray(frame.data);
  canvas.getContext('2d')?.putImageData(new ImageData(pixels, frame.width, frame.height), 0, 0);
  return frame.sequence;
}

type Inspector = ReturnType<typeof useLiveInspector>;

function normalized(event: PointerEvent<HTMLCanvasElement> | React.MouseEvent<HTMLCanvasElement>) {
  const bounds = event.currentTarget.getBoundingClientRect();
  return {
    x: Math.min(1, Math.max(0, (event.clientX - bounds.left) / bounds.width)),
    y: Math.min(1, Math.max(0, (event.clientY - bounds.top) / bounds.height)),
  };
}

// Pointer and key handlers for the canvas. Interact forwards touches and keys; Inspect
// hovers, selects on click and opens source on the configured gesture.
function useLivePointer(
  canvas: RefObject<HTMLCanvasElement | null>,
  mode: 'interact' | 'inspect',
  inspector: Inspector,
  preferences: Parameters<typeof sourceMouseMatches>[0],
) {
  const down = useRef(false);
  const last = useRef<{ x: number; y: number } | undefined>(undefined);
  const send = (point: { x: number; y: number }, pressure: 0 | 1): void => {
    void window.bkb.liveInput({ type: 'touch', ...point, pressure }).catch(() => undefined);
  };
  return {
    lastPoint: () => last.current,
    onPointerDown: (event: PointerEvent<HTMLCanvasElement>) => {
      if (mode !== 'interact' || event.button !== 0) return;
      canvas.current?.setPointerCapture(event.pointerId);
      down.current = true;
      send(normalized(event), 1);
    },
    onPointerMove: (event: PointerEvent<HTMLCanvasElement>) => {
      const point = normalized(event);
      if (mode === 'inspect') inspector.hoverAt(point);
      else if (down.current) send(point, 1);
    },
    onPointerUp: (event: PointerEvent<HTMLCanvasElement>) => {
      if (mode !== 'interact' || !down.current) return;
      down.current = false;
      send(normalized(event), 0);
    },
    onClick: (event: React.MouseEvent<HTMLCanvasElement>) => {
      if (mode !== 'inspect') return;
      last.current = normalized(event);
      void inspector.select(last.current, undefined, sourceMouseMatches(preferences, event));
    },
    onAuxClick: (event: React.MouseEvent<HTMLCanvasElement>) => {
      if (mode !== 'inspect' || !sourceMouseMatches(preferences, event)) return;
      event.preventDefault();
      last.current = normalized(event);
      void inspector.select(last.current, undefined, true);
    },
    onKeyDown: (event: React.KeyboardEvent<HTMLCanvasElement>) => {
      if (mode !== 'interact' || event.metaKey || event.ctrlKey) return;
      if (event.key.length !== 1 && !FORWARDED_KEYS.has(event.key)) return;
      event.preventDefault();
      void window.bkb.liveInput({ type: 'key', key: event.key }).catch(() => undefined);
    },
  };
}
