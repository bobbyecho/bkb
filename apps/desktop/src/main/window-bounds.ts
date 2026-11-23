export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

const DEFAULT_SHARE = 0.9;
const DEFAULT_CAP = { width: 1760, height: 1100 };
const MINIMUM = { width: 1280, height: 800 };
// At least this much of a restored window must stay on a display, or it is unreachable.
const REACHABLE = { width: 160, height: 80 };

// Never larger than the display, so a small screen does not get an off-screen window.
export function minimumSize(workArea: Rect): { width: number; height: number } {
  return {
    width: Math.min(MINIMUM.width, workArea.width),
    height: Math.min(MINIMUM.height, workArea.height),
  };
}

export function defaultBounds(workArea: Rect): Rect {
  const floor = minimumSize(workArea);
  const width = Math.max(floor.width, Math.min(DEFAULT_CAP.width, share(workArea.width)));
  const height = Math.max(floor.height, Math.min(DEFAULT_CAP.height, share(workArea.height)));
  return {
    width,
    height,
    x: workArea.x + Math.round((workArea.width - width) / 2),
    y: workArea.y + Math.round((workArea.height - height) / 2),
  };
}

function share(length: number): number {
  return Math.round(length * DEFAULT_SHARE);
}

function overlap(a: Rect, b: Rect): { width: number; height: number } {
  return {
    width: Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x),
    height: Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y),
  };
}

// The saved window when it is still reachable on a connected display (sized within that
// display and above the minimum); otherwise the default on the primary display.
export function restoredBounds(saved: Rect | undefined, workAreas: Rect[], primary: Rect): Rect {
  const display =
    saved &&
    workAreas.find((area) => {
      const shared = overlap(saved, area);
      return shared.width >= REACHABLE.width && shared.height >= REACHABLE.height;
    });
  if (!saved || !display) return defaultBounds(primary);
  const floor = minimumSize(display);
  return {
    ...saved,
    width: Math.min(Math.max(saved.width, floor.width), display.width),
    height: Math.min(Math.max(saved.height, floor.height), display.height),
  };
}
