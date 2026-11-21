import { useRef } from 'react';
import type { PointerEvent } from 'react';

// Keyboard and pointer resizing for adjoining panes. The owner maps pointer
// positions to a value; the splitter only clamps and reports it.
export function Splitter({
  label,
  controls,
  orientation,
  value,
  min,
  max,
  step = 2,
  valueText,
  fromPointer,
  change,
}: {
  label: string;
  controls: string;
  orientation: 'vertical' | 'horizontal';
  value: number;
  min: number;
  max: number;
  step?: number;
  valueText: string;
  fromPointer: (event: PointerEvent<HTMLDivElement>) => number | undefined;
  change: (value: number) => void;
}): React.JSX.Element {
  const pointer = useRef<number | null>(null);
  const set = (next: number): void => change(Math.min(max, Math.max(min, next)));
  const [decrease, increase] =
    orientation === 'vertical' ? ['ArrowLeft', 'ArrowRight'] : ['ArrowUp', 'ArrowDown'];
  return (
    <div
      className={`ui-splitter ui-splitter--${orientation}`}
      role="separator"
      tabIndex={0}
      aria-label={label}
      aria-orientation={orientation}
      aria-controls={controls}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={Math.round(value)}
      aria-valuetext={valueText}
      onKeyDown={(event) => {
        const changes: Record<string, number> = {
          [decrease]: value - step,
          [increase]: value + step,
          Home: min,
          End: max,
        };
        const next = changes[event.key];
        if (next === undefined) return;
        event.preventDefault();
        set(next);
      }}
      onPointerDown={(event) => {
        pointer.current = event.pointerId;
        event.currentTarget.setPointerCapture(event.pointerId);
        event.preventDefault();
        event.currentTarget.focus();
      }}
      onPointerMove={(event) => {
        if (pointer.current !== event.pointerId) return;
        const next = fromPointer(event);
        if (next !== undefined) set(next);
      }}
      onPointerUp={(event) => {
        pointer.current = null;
        event.currentTarget.releasePointerCapture(event.pointerId);
      }}
      onPointerCancel={() => {
        pointer.current = null;
      }}
    />
  );
}
