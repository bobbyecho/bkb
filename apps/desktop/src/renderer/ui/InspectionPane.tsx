import { useId } from 'react';
import type { ReactNode } from 'react';
import { Button } from './Button';
import { Splitter } from './Splitter';
import { useInspectionLayout } from './use-inspection-layout';

export function InspectionPane({
  scope,
  label,
  selectedId,
  listReady = true,
  list,
  inline = false,
  detail,
  close,
}: {
  scope: string;
  label: string;
  selectedId: string;
  listReady?: boolean;
  // A function receives the pane's mode; with `inline`, a narrow pane keeps the list on screen
  // and the list shows the detail itself (an accordion) instead of swapping to a detail view.
  list: ReactNode | ((context: { wide: boolean }) => ReactNode);
  inline?: boolean;
  // A function lets the detail draw its own close control (the pane then adds no back row).
  detail: ReactNode | ((controls: { close: () => void; wide: boolean }) => ReactNode);
  close: () => void;
}): React.JSX.Element {
  const pane = useInspectionLayout(scope, selectedId, listReady);
  const id = useId();
  const accordion = inline && !pane.wide;
  return (
    <div
      className="ui-inspection"
      ref={pane.root}
      data-wide={pane.wide}
      data-detail={!!selectedId}
      style={
        pane.wide && selectedId
          ? {
              gridTemplateColumns: `minmax(0, ${pane.ratio}fr) var(--splitter-hit) minmax(var(--detail-min-width), ${100 - pane.ratio}fr)`,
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
        hidden={!pane.wide && !!selectedId && !accordion}
        onScrollCapture={pane.rememberScroll}
        onClickCapture={pane.rememberFocus}
      >
        {typeof list === 'function' ? list({ wide: pane.wide }) : list}
      </div>
      {selectedId && !accordion && (
        <>
          {pane.wide && (
            <InspectionSplitter
              label={label}
              controls={id + '-list ' + id + '-detail'}
              pane={pane}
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
            <DetailContent detail={detail} close={close} wide={pane.wide} label={label} />
          </div>
        </>
      )}
    </div>
  );
}

function InspectionSplitter({
  label,
  controls,
  pane,
}: {
  label: string;
  controls: string;
  pane: ReturnType<typeof useInspectionLayout>;
}): React.JSX.Element {
  return (
    <Splitter
      label={label + ' pane width'}
      controls={controls}
      orientation="vertical"
      value={pane.ratio}
      min={35}
      max={65}
      valueText={`${Math.round(pane.ratio)}% list`}
      fromPointer={(event) => {
        const bounds = pane.root.current?.getBoundingClientRect();
        return bounds?.width ? ((event.clientX - bounds.left) / bounds.width) * 100 : undefined;
      }}
      change={pane.resize}
    />
  );
}

function DetailContent({
  detail,
  close,
  wide,
  label,
}: {
  detail: ReactNode | ((controls: { close: () => void; wide: boolean }) => ReactNode);
  close: () => void;
  wide: boolean;
  label: string;
}): React.JSX.Element {
  if (typeof detail === 'function') return <>{detail({ close, wide })}</>;
  return (
    <>
      <div className="ui-inspection-back">
        <Button onClick={close}>{wide ? 'Close details' : 'Back to ' + label}</Button>
      </div>
      {detail}
    </>
  );
}
