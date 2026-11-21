import { useId, useRef } from 'react';
import type { ReactNode, RefObject } from 'react';
import { Button } from './Button';
import { useInspectionLayout } from './use-inspection-layout';

export function InspectionPane({
  scope,
  label,
  selectedId,
  listReady = true,
  list,
  detail,
  close,
}: {
  scope: string;
  label: string;
  selectedId: string;
  listReady?: boolean;
  list: ReactNode;
  detail: ReactNode;
  close: () => void;
}): React.JSX.Element {
  const pane = useInspectionLayout(scope, selectedId, listReady);
  const id = useId();
  return (
    <div
      className="ui-inspection"
      ref={pane.root}
      data-wide={pane.wide}
      data-detail={!!selectedId}
      style={
        pane.wide && selectedId
          ? {
              gridTemplateColumns: `minmax(0, ${pane.ratio}fr) var(--splitter-hit) minmax(0, ${100 - pane.ratio}fr)`,
            }
          : undefined
      }
    >
      <div
        ref={pane.list}
        id={id + '-list'}
        className="ui-inspection-list"
        role="region"
        aria-label={label + ' list'}
        tabIndex={-1}
        hidden={!pane.wide && !!selectedId}
        onScrollCapture={pane.rememberScroll}
        onClickCapture={pane.rememberFocus}
      >
        {list}
      </div>
      {selectedId && (
        <>
          {pane.wide && (
            <PaneDivider
              label={label}
              controls={id + '-list ' + id + '-detail'}
              root={pane.root}
              ratio={pane.ratio}
              resize={pane.resize}
            />
          )}
          <div
            ref={pane.detail}
            id={id + '-detail'}
            className="ui-inspection-detail"
            role="region"
            aria-label={label + ' details'}
            onScroll={pane.rememberDetail}
          >
            <div className="ui-inspection-back">
              <Button onClick={close}>{pane.wide ? 'Close details' : 'Back to ' + label}</Button>
            </div>
            {detail}
          </div>
        </>
      )}
    </div>
  );
}
function PaneDivider({
  label,
  controls,
  root,
  ratio,
  resize,
}: {
  label: string;
  controls: string;
  root: RefObject<HTMLDivElement | null>;
  ratio: number;
  resize: (ratio: number) => void;
}): React.JSX.Element {
  const pointer = useRef<number | null>(null);
  return (
    <div
      className="ui-pane-divider"
      role="separator"
      tabIndex={0}
      aria-label={label + ' pane width'}
      aria-orientation="vertical"
      aria-controls={controls}
      aria-valuemin={35}
      aria-valuemax={65}
      aria-valuenow={Math.round(ratio)}
      aria-valuetext={`${Math.round(ratio)}% list`}
      onKeyDown={(event) => {
        const changes: Record<string, number> = {
          ArrowLeft: ratio - 2,
          ArrowRight: ratio + 2,
          Home: 35,
          End: 65,
        };
        const next = changes[event.key];
        if (next === undefined) return;
        event.preventDefault();
        resize(next);
      }}
      onPointerDown={(event) => {
        pointer.current = event.pointerId;
        event.currentTarget.setPointerCapture(event.pointerId);
        event.preventDefault();
        event.currentTarget.focus();
      }}
      onPointerMove={(event) => {
        if (pointer.current !== event.pointerId) return;
        const bounds = root.current?.getBoundingClientRect();
        if (bounds?.width) resize(((event.clientX - bounds.left) / bounds.width) * 100);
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
