export interface DiffLine {
  kind: 'same' | 'added' | 'removed';
  text: string;
}

// Lengths of the longest common run of lines from `i` of `a` and `j` of `b` on, as a table.
function commonLengths(a: string[], b: string[]): number[][] {
  const table = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  const cell = (i: number, j: number): number => table[i]?.[j] ?? 0;
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--) {
      const row = table[i];
      if (row)
        row[j] = a[i] === b[j] ? cell(i + 1, j + 1) + 1 : Math.max(cell(i + 1, j), cell(i, j + 1));
    }
  return table;
}

// A line diff of two formatted JSON files (longest common subsequence). Files are small, so the
// quadratic table stays cheap. `before` may be empty: every line is then added.
export function diffLines(before: string, after: string): DiffLine[] {
  const a = before ? before.split('\n') : [];
  const b = after ? after.split('\n') : [];
  const table = commonLengths(a, b);
  const cell = (i: number, j: number): number => table[i]?.[j] ?? 0;
  const lines: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    const left = a[i];
    const right = b[j];
    if (left !== undefined && left === right) {
      lines.push({ kind: 'same', text: left });
      i++;
      j++;
    } else if (left !== undefined && (right === undefined || cell(i + 1, j) >= cell(i, j + 1))) {
      lines.push({ kind: 'removed', text: left });
      i++;
    } else if (right !== undefined) {
      lines.push({ kind: 'added', text: right });
      j++;
    }
  }
  return lines;
}

// The changed lines with `context` unchanged lines around them; a gap becomes one "…" line.
export function trimmedDiff(lines: DiffLine[], context = 2): DiffLine[] {
  const near = lines.map((_, index) =>
    lines.some((line, other) => line.kind !== 'same' && Math.abs(other - index) <= context),
  );
  const shown: DiffLine[] = [];
  lines.forEach((line, index) => {
    if (near[index]) shown.push(line);
    else if (shown.at(-1)?.text !== '…') shown.push({ kind: 'same', text: '…' });
  });
  return shown;
}
