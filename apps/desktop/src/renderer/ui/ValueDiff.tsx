import { DataTable } from './DataTable';
import { Stack } from './Layout';
import type { DiffPreview, DiffRow } from './diff-row';

function DiffValue({ preview }: { preview: DiffPreview | null }): React.JSX.Element {
  if (preview === null) return <span>None</span>;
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

// Changed values as rows of path, before and after. The caption is the table's accessible name.
export function ValueDiff({
  caption,
  rows,
}: {
  caption: string;
  rows: DiffRow[];
}): React.JSX.Element {
  return (
    <DataTable caption={caption} headers={['Field', 'Before', 'After']} layout="equal">
      {rows.map((row) => (
        <tr key={row.id}>
          <th scope="row">
            <Stack>
              <span className="code path">{row.path}</span>
              {row.note && <span>{row.note}</span>}
            </Stack>
          </th>
          <td>
            <DiffValue preview={row.before} />
          </td>
          <td>
            <DiffValue preview={row.after} />
          </td>
        </tr>
      ))}
    </DataTable>
  );
}
