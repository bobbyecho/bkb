import type { MouseEvent } from 'react';
import type { InspectionFrame, NavigationPreferences } from '@bkb/protocol';
import { Button } from './ui/Button';
import { Stack } from './ui/Layout';
import { sourceMouseMatches, sourceKeyMatches } from './source-input';
export function InspectionImage({
  frame,
  busy,
  preferences,
  point,
  inspect,
}: {
  frame: InspectionFrame;
  busy: boolean;
  preferences: NavigationPreferences | undefined;
  point: { x: number; y: number } | undefined;
  inspect: (point: { x: number; y: number }, open: boolean) => void;
}): React.JSX.Element {
  const mouse = (event: MouseEvent<HTMLButtonElement>, auxiliary = false): void => {
    const open = sourceMouseMatches(preferences, event);
    if (auxiliary && !open) return;
    if (open) event.preventDefault();
    const next = imagePoint(event, auxiliary);
    if (next) inspect(next, open);
  };
  return (
    <Stack>
      <Button
        variant="image"
        disabled={busy}
        aria-label="Select element in captured screen; keyboard selects center"
        onClick={(event) => mouse(event)}
        onAuxClick={(event) => mouse(event, true)}
        onMouseDown={(event) => {
          if (sourceMouseMatches(preferences, event)) event.preventDefault();
        }}
        onContextMenu={(event) => {
          if (sourceMouseMatches(preferences, event)) event.preventDefault();
        }}
        onKeyDown={(event) => {
          if (sourceKeyMatches(preferences, event)) {
            event.preventDefault();
            inspect(point ?? { x: 0.5, y: 0.5 }, true);
          }
        }}
      >
        <img
          src={frame.frame.image}
          width={frame.frame.width}
          height={frame.frame.height}
          className="inspector-image"
          alt="Inspection frame"
        />
      </Button>
      <p>
        {frame.frame.width} × {frame.frame.height} pixels · Captured{' '}
        {new Date(frame.frame.capturedAt).toLocaleTimeString()}
      </p>
    </Stack>
  );
}
function imagePoint(
  event: MouseEvent<HTMLButtonElement>,
  auxiliary: boolean,
): { x: number; y: number } | undefined {
  const image = event.currentTarget.querySelector('img');
  if (!image) return;
  const bounds = image.getBoundingClientRect();
  if (!bounds.width || !bounds.height) return;
  const point =
    !auxiliary && event.detail === 0
      ? { x: 0.5, y: 0.5 }
      : {
          x: (event.clientX - bounds.left) / bounds.width,
          y: (event.clientY - bounds.top) / bounds.height,
        };
  return point.x >= 0 && point.x <= 1 && point.y >= 0 && point.y <= 1 ? point : undefined;
}
