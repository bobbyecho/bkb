import { useEffect, useRef, useState } from 'react';
import type { PointerEvent, ReactNode, RefObject } from 'react';
import type { LiveHover, LiveStart, PreviewRequest } from '@bkb/protocol';
import { MirrorStats } from './live-stats';
import { useMirrorStatsSetting } from './use-device-panel';
import { LiveDecoder } from './live-decoder';
import { DeviceTools } from './DeviceTools';
import { useLiveInspector } from './use-live-inspector';
import { useSourceBindings } from './use-inspector';
import { sourceMouseMatches } from './source-input';
import { operationError } from './use-agent';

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
  deviceId,
  name,
  fallback,
  progress,
  mode,
  setMode,
  inspectable,
}: {
  // Absent before an app is bound: the screen is then a view-only mirror of the device.
  request: PreviewRequest | undefined;
  deviceId: string;
  name: string;
  fallback: ReactNode;
  progress: ReactNode;
  mode: Mode;
  setMode: (mode: Mode) => void;
  inspectable: boolean;
}): React.JSX.Element {
  const [start, setStart] = useState<LiveStart | { error: string }>();
  const host = useRef<HTMLDivElement>(null);
  const latest = useRef(request);
  latest.current = request;
  // The binding the running session already accepts input for.
  const bound = useRef<string | undefined>(undefined);
  const width = (): number => {
    // Ask for about the size the screen is shown at, so the picture stays sharp.
    const shown = (host.current?.clientWidth ?? 400) * window.devicePixelRatio;
    return Math.min(1080, Math.max(400, Math.round(shown)));
  };
  // One stream per device: it starts as a view-only mirror and is upgraded in place when an
  // app is bound, so the picture never restarts when Connect finishes.
  useEffect(() => {
    let active = true;
    const first = latest.current;
    bound.current = first?.bindingId;
    (first ? window.bkb.startLive(first, width()) : window.bkb.startLiveMirror(deviceId, width()))
      .then((result) => active && setStart(result))
      .catch((failure: unknown) => active && setStart({ error: operationError(failure) }));
    return () => {
      active = false;
      void window.bkb.stopLive().catch(() => undefined);
    };
  }, [deviceId]);
  const bindingId = request?.bindingId;
  const running = !!start && !('error' in start) && start.available;
  useEffect(() => {
    if (!request || !running || bound.current === bindingId) return;
    bound.current = bindingId;
    window.bkb
      .bindLive(request, width())
      .then(setStart)
      .catch((failure: unknown) => setStart({ error: operationError(failure) }));
  }, [bindingId, running]);
  return (
    <div className="device-host" ref={host}>
      {!start ? (
        <DeviceSkeleton label="Connecting to the device…" progress={progress} />
      ) : 'error' in start ? (
        <>
          {fallback}
          <p role="alert">{start.error}</p>
        </>
      ) : !start.available ? (
        (request && fallback) || <DeviceSkeleton label={start.reason} progress={progress} />
      ) : (
        <LiveScreen
          request={request}
          name={name}
          progress={progress}
          input={start.input}
          mode={mode}
          setMode={setMode}
          inspectable={inspectable}
        />
      )}
    </div>
  );
}

type Mode = 'interact' | 'inspect';

// Frame rate and input delay over the picture, refreshed twice a second.
function MirrorStatsReadout({ stats }: { stats: MirrorStats }): React.JSX.Element {
  const [shown, setShown] = useState(() => stats.snapshot(performance.now()));
  useEffect(() => {
    const timer = setInterval(() => setShown(stats.snapshot(performance.now())), 500);
    return () => clearInterval(timer);
  }, [stats]);
  const delay = shown.inputToFrameMs === undefined ? 'no input yet' : `${shown.inputToFrameMs} ms`;
  return (
    <p className="device-stats" role="status" aria-label="Live preview statistics">
      {shown.fps} fps · input to frame {delay}
    </p>
  );
}

function LiveScreen({
  request,
  name,
  progress,
  input,
  mode,
  setMode,
  inspectable,
}: {
  request: PreviewRequest | undefined;
  name: string;
  progress: ReactNode;
  input: boolean;
  mode: Mode;
  setMode: (mode: Mode) => void;
  inspectable: boolean;
}): React.JSX.Element {
  const canvas = useRef<HTMLCanvasElement>(null);
  const inspector = useLiveInspector(request, inspectable && !!request);
  const bindings = useSourceBindings();
  const [pinned, setPinned] = useState<LiveHover | null>(null);
  const stats = useRef(new MirrorStats());
  const [showStats] = useMirrorStatsSetting();
  const pointer = useLivePointer(
    canvas,
    input ? mode : 'view',
    inspector,
    bindings.preferences,
    setPinned,
    () => stats.current.inputSent(performance.now()),
  );
  const [ready, setReady] = useState(false);
  useLiveFrames(canvas, () => {
    stats.current.framePainted(performance.now());
    setReady(true);
  });
  const cancelled = useCancelledNotice(mode);
  useModeShortcuts(mode, setMode);
  useEffect(() => {
    if (mode === 'inspect') inspector.retry();
    else {
      inspector.clearHover();
      setPinned(null);
    }
  }, [mode]);
  const shown = mode === 'inspect' ? (inspector.hover ?? pinned) : null;
  return (
    <div className="device-stage" role="group" aria-label="Live device" data-mode={mode}>
      <div className="live-screen" data-mode={mode}>
        <div className="device-frame">
          <div className="device-screen" data-ready={ready}>
            <canvas ref={canvas} tabIndex={0} aria-label={`Live screen of ${name}`} {...pointer} />
            {!ready && <DevicePlaceholder label="Waiting for the device screen…" />}
            {progress}
            {ready && showStats && <MirrorStatsReadout stats={stats.current} />}
            {ready && shown && <InspectBox hover={shown} pinned={!inspector.hover && !!pinned} />}
          </div>
        </div>
      </div>
      {cancelled && (
        <p className="device-toast" role="status">
          Inspection cancelled
        </p>
      )}
      {inspector.error && (
        <p className="device-toast device-toast--error" role="alert">
          {inspector.error}
        </p>
      )}
      <DeviceTools disabled={!input} />
    </div>
  );
}

// ⌘J selects Interact, ⌘K selects Inspect, and Escape returns to Interact.
function useModeShortcuts(mode: Mode, setMode: (mode: Mode) => void): void {
  const latest = useRef({ mode, setMode });
  latest.current = { mode, setMode };
  useEffect(() => {
    const toggle = (event: KeyboardEvent): void => {
      const command = (event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey;
      if (command && (event.code === 'KeyJ' || event.code === 'KeyK')) {
        event.preventDefault();
        latest.current.setMode(event.code === 'KeyJ' ? 'interact' : 'inspect');
      } else if (event.key === 'Escape') latest.current.setMode('interact');
    };
    window.addEventListener('keydown', toggle);
    return () => window.removeEventListener('keydown', toggle);
  }, []);
}

// A short notice after leaving Inspect.
function useCancelledNotice(mode: Mode): boolean {
  const [shown, setShown] = useState(false);
  const previous = useRef(mode);
  useEffect(() => {
    const left = previous.current === 'inspect' && mode !== 'inspect';
    previous.current = mode;
    if (!left) return;
    setShown(true);
    const timer = setTimeout(() => setShown(false), 1600);
    return () => clearTimeout(timer);
  }, [mode]);
  return shown;
}

// A phone-shaped stand-in shown until the first frame arrives, so the panel looks finished
// while the device is still starting.
function DevicePlaceholder({ label }: { label: string }): React.JSX.Element {
  return (
    <div className="device-placeholder" role="status">
      <span className="device-spinner" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

// A black phone with instructions, shown while no app is connected: mirroring the device
// then would look usable although nothing in it can be inspected.
export function OfflineDevice({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}): React.JSX.Element {
  return (
    <div className="device-stage" data-mode="interact">
      <div className="live-screen">
        <div className="device-frame">
          <div className="device-screen">
            <div className="device-placeholder device-placeholder--off" role="status">
              <div className="device-offline">
                <strong>{title}</strong>
                <span>{children}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
      <DeviceTools disabled />
    </div>
  );
}

function DeviceSkeleton({
  label,
  progress,
}: {
  label: string;
  progress: ReactNode;
}): React.JSX.Element {
  return (
    <div className="device-stage" data-mode="interact">
      <div className="live-screen">
        <div className="device-frame">
          <div className="device-screen">
            <DevicePlaceholder label={label} />
            {progress}
          </div>
        </div>
      </div>
      <DeviceTools disabled />
    </div>
  );
}

function InspectBox({ hover, pinned }: { hover: LiveHover; pinned: boolean }): React.JSX.Element {
  const { x, y, width, height } = hover.bounds;
  return (
    <div
      className={pinned ? 'inspect-box inspect-box--pinned' : 'inspect-box'}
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

function useLiveFrames(canvas: RefObject<HTMLCanvasElement | null>, onFrame: () => void): void {
  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const decoder = new LiveDecoder(element);
    const unsubscribe = window.bkb.onLiveFrame((frame) => {
      decoder.push(frame);
      onFrame();
    });
    return () => {
      unsubscribe();
      decoder.close();
    };
  }, [canvas]);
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
// outlines the component under the pointer, a plain click pins the outline and the source
// gesture (Command-click, or Ctrl-click, by default) opens the source in the editor.
function useLivePointer(
  canvas: RefObject<HTMLCanvasElement | null>,
  mode: 'interact' | 'inspect' | 'view',
  inspector: Inspector,
  preferences: Parameters<typeof sourceMouseMatches>[0],
  pin: (hover: LiveHover | null) => void,
  onInput: () => void,
) {
  const down = useRef(false);
  const send = (point: { x: number; y: number }, pressure: 0 | 1): void => {
    onInput();
    void window.bkb.liveInput({ type: 'touch', ...point, pressure }).catch(() => undefined);
  };
  // Moves arrive faster than frames are drawn; only the latest position per frame is sent.
  const latestMove = useRef<{ x: number; y: number } | null>(null);
  const moveHandle = useRef(0);
  const dropPendingMove = (): void => {
    cancelAnimationFrame(moveHandle.current);
    moveHandle.current = 0;
    latestMove.current = null;
  };
  const sendMoveNextFrame = (point: { x: number; y: number }): void => {
    latestMove.current = point;
    if (moveHandle.current) return;
    moveHandle.current = requestAnimationFrame(() => {
      moveHandle.current = 0;
      const move = latestMove.current;
      latestMove.current = null;
      if (move && down.current) send(move, 1);
    });
  };
  useEffect(() => dropPendingMove, []);
  const choose = (event: React.MouseEvent<HTMLCanvasElement>): void => {
    if (sourceMouseMatches(preferences, event)) {
      event.preventDefault();
      void inspector.open(normalized(event));
    } else pin(inspector.hover);
  };
  return {
    onPointerDown: (event: PointerEvent<HTMLCanvasElement>) => {
      if (mode !== 'interact' || event.button !== 0) return;
      canvas.current?.setPointerCapture(event.pointerId);
      down.current = true;
      send(normalized(event), 1);
    },
    onPointerMove: (event: PointerEvent<HTMLCanvasElement>) => {
      const point = normalized(event);
      if (mode === 'inspect') inspector.hoverAt(point);
      else if (down.current) sendMoveNextFrame(point);
    },
    onPointerUp: (event: PointerEvent<HTMLCanvasElement>) => {
      if (mode !== 'interact' || !down.current) return;
      down.current = false;
      dropPendingMove();
      send(normalized(event), 0);
    },
    onClick: (event: React.MouseEvent<HTMLCanvasElement>) => {
      if (mode !== 'inspect') return;
      if (inspector.ready) choose(event);
      else inspector.retry();
    },
    onAuxClick: (event: React.MouseEvent<HTMLCanvasElement>) => {
      if (mode === 'inspect' && sourceMouseMatches(preferences, event)) choose(event);
    },
    onKeyDown: (event: React.KeyboardEvent<HTMLCanvasElement>) => {
      if (mode !== 'interact' || event.metaKey || event.ctrlKey) return;
      if (event.key.length !== 1 && !FORWARDED_KEYS.has(event.key)) return;
      event.preventDefault();
      void window.bkb.liveInput({ type: 'key', key: event.key }).catch(() => undefined);
    },
  };
}
