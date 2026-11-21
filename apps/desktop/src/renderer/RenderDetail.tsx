import { useState } from 'react';
import type { RenderRow, RenderCommit, Target } from '@bkb/protocol';
import { renderCauseLabel } from '@bkb/protocol';
import { PanelSection, Stack } from './ui/Layout';
import { Field, SelectField } from './ui/Fields';
import { DataTable } from './ui/DataTable';
import { RenderSource } from './RenderSource';
export function RenderDetail({
  row,
  target,
}: {
  row: RenderRow;
  target: Target;
}): React.JSX.Element {
  const [eventId, setEventId] = useState('');
  const selected = row.history.find((entry) => entry.eventId === eventId) ?? row.history.at(-1);
  const commit = selected?.commit ?? row.latest;
  return (
    <>
      <PanelSection>
        <h2>{row.latest.displayName}</h2>
        <p className="code path">{row.id}</p>
        <p>
          {row.latest.renderCount} re-renders · {row.latest.mountCount} mounts ·{' '}
          {row.unmounted ? 'Unmounted' : 'No unmount retained'}
        </p>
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
        <p>
          Backend: {commit.backend ?? 'Not reported'} · Renderer:{' '}
          {commit.rendererId ?? 'Not reported'}
        </p>
        <RenderSource row={row} target={target} />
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
    </>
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
  return (
    <DataTable
      caption="Component value changes"
      headers={['Field', 'Before', 'After']}
      layout="equal"
    >
      {commit.changes.map((change, index) => (
        <tr key={index}>
          <th scope="row">
            <Stack>
              <span className="code path">
                {change.category}.{change.field}
              </span>
              <span>
                {change.comparison === 'reference-only'
                  ? 'Reference changed; equal visible previews'
                  : 'Value changed'}
              </span>
            </Stack>
          </th>
          <td>
            <RenderValue preview={change.before} />
          </td>
          <td>
            <RenderValue preview={change.after} />
          </td>
        </tr>
      ))}
    </DataTable>
  );
}
function RenderValue({
  preview,
}: {
  preview: RenderCommit['changes'][number]['before'];
}): React.JSX.Element {
  if (preview.status === 'available' || preview.status === 'truncated')
    return (
      <Stack>
        <pre>{preview.text}</pre>
        {preview.status === 'truncated' && <span>Truncated preview</span>}
      </Stack>
    );
  return (
    <span>
      {preview.status === 'redacted' ? 'Redacted' : preview.status + ': ' + preview.reason}
    </span>
  );
}
