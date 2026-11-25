import { useState } from 'react';
import type { RenderRow, RenderCommit, Target } from '@bkb/protocol';
import { renderCauseLabel } from '@bkb/protocol';
import { PanelSection } from './ui/Layout';
import { DetailPanel } from './ui/DetailPanel';
import type { DetailControls } from './ui/InspectionPane';
import { StatusBadge } from './ui/StatusBadge';
import { Field, SelectField } from './ui/Fields';
import { ValueDiff } from './ui/ValueDiff';
import { renderChangeRows } from './render-change-rows';
import { RenderSource } from './RenderSource';
export function RenderDetail({
  row,
  target,
  controls,
}: {
  row: RenderRow;
  target: Target;
  controls: DetailControls;
}): React.JSX.Element {
  const [eventId, setEventId] = useState('');
  const selected = row.history.find((entry) => entry.eventId === eventId) ?? row.history.at(-1);
  const commit = selected?.commit ?? row.latest;
  return (
    <DetailPanel
      label="Component"
      lead={row.latest.displayName}
      {...(row.unmounted ? { badge: <StatusBadge>Unmounted</StatusBadge> } : {})}
      actions={<RenderSource row={row} target={target} />}
      facts={[
        { label: 'Re-renders', value: String(row.latest.renderCount), mono: true },
        { label: 'Mounts', value: String(row.latest.mountCount), mono: true },
        { label: 'Backend', value: commit.backend ?? 'Not reported' },
        { label: 'Renderer', value: commit.rendererId ?? 'Not reported' },
        row.source
          ? {
              label: 'Defined in',
              value: '',
              pathStart: `${row.source.file}:${row.source.line}:${row.source.column}`,
            }
          : { label: 'Defined in', value: 'Unknown' },
        { label: 'Instance', value: row.id, mono: true },
      ]}
      controls={controls}
      tone="plain"
    >
      <PanelSection>
        <Field>
          Retained commit
          <SelectField
            aria-label="Retained commit"
            value={selected?.eventId ?? ''}
            onChange={(event) => setEventId(event.target.value)}
          >
            {[...row.history].reverse().map((entry) => (
              <option key={entry.eventId} value={entry.eventId}>
                {entry.commit.phase === 'mount' ? 'Mount' : 'Update ' + entry.commit.renderCount} ·{' '}
                {new Date(entry.timestamp).toLocaleTimeString()}
              </option>
            ))}
          </SelectField>
        </Field>
        <p>
          Only the latest 20 retained commits are available. Missing events do not imply that a
          component skipped rendering.
        </p>
      </PanelSection>
      <PanelSection>
        <h3>Why it re-rendered</h3>
        <p>{renderCauseLabel(commit)}</p>
        {commit.causes.map((cause, index) => (
          <p key={index}>
            {cause.kind === 'unknown'
              ? cause.reason
              : cause.kind === 'parent'
                ? 'Possible parent influence from ' + cause.parentInstanceId
                : 'Observed ' + cause.kind + ' change'}
          </p>
        ))}
        {commit.truncated && (
          <p role="status">Some values or work were omitted. Causes may be incomplete.</p>
        )}
        {commit.phase === 'mount' && <p>This is an initial mount, not a re-render.</p>}
      </PanelSection>
      <PanelSection>
        <h3>Before / after</h3>
        <RenderChanges commit={commit} />
      </PanelSection>
    </DetailPanel>
  );
}
function RenderChanges({ commit }: { commit: RenderCommit }): React.JSX.Element {
  if (!commit.changes.length)
    return (
      <p>
        No own value changes were observed for this commit. Parent influence is possible only when
        supported by evidence.
      </p>
    );
  return <ValueDiff caption="Component value changes" rows={renderChangeRows(commit.changes)} />;
}
