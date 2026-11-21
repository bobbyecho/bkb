import type { RenderHostTarget } from '../../../protocol/src/renders-provider';
export interface RenderRect {
  x: number;
  y: number;
  width: number;
  height: number;
}
export type NativeMeasure = (
  tag: number,
  receive: (x: number, y: number, width: number, height: number) => void,
) => void;
export function validRect(rect: RenderRect): boolean {
  return (
    [rect.x, rect.y, rect.width, rect.height].every(Number.isFinite) &&
    rect.width > 0 &&
    rect.height > 0
  );
}
function intersect(a: RenderRect, b: RenderRect): RenderRect | undefined {
  const x = Math.max(a.x, b.x),
    y = Math.max(a.y, b.y);
  const rect = {
    x,
    y,
    width: Math.min(a.x + a.width, b.x + b.width) - x,
    height: Math.min(a.y + a.height, b.y + b.height) - y,
  };
  return validRect(rect) ? rect : undefined;
}
function measureRect(tag: number, measure: NativeMeasure): Promise<RenderRect | undefined> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(undefined), 200);
    try {
      measure(tag, (x, y, width, height) => {
        clearTimeout(timer);
        const rect = { x, y, width, height };
        resolve(validRect(rect) ? rect : undefined);
      });
    } catch {
      clearTimeout(timer);
      resolve(undefined);
    }
  });
}
export async function measureTargets(
  targets: RenderHostTarget[],
  root: RenderRect,
  measure: NativeMeasure,
): Promise<RenderRect | undefined> {
  const boxes = await Promise.all(
    targets.slice(0, 4).map(async (target) => {
      const measured = await Promise.all(
        [target.tag, ...target.clips.slice(0, 4)].map((tag) => measureRect(tag, measure)),
      );
      let rect = measured[0];
      for (const clip of [root, ...measured.slice(1)])
        rect = rect && clip ? intersect(rect, clip) : undefined;
      return rect;
    }),
  );
  const visible = boxes.filter((rect): rect is RenderRect => !!rect);
  if (!visible.length) return;
  const x = Math.min(...visible.map((rect) => rect.x)),
    y = Math.min(...visible.map((rect) => rect.y));
  return {
    x: x - root.x,
    y: y - root.y,
    width: Math.max(...visible.map((rect) => rect.x + rect.width)) - x,
    height: Math.max(...visible.map((rect) => rect.y + rect.height)) - y,
  };
}
