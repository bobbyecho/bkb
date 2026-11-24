// A value as the app reported it: text to show, withheld on purpose, or not available.
export type DiffPreview =
  | { status: 'available'; text: string }
  | { status: 'truncated'; text: string }
  | { status: 'redacted' }
  | { status: 'unavailable'; reason: string }
  | { status: 'omitted'; reason: string };

export interface DiffRow {
  id: string;
  path: string;
  // One short sentence under the path, for example why equal-looking values count as changed.
  note?: string;
  // Null where the path does not exist on that side: an added path has no `before`.
  before: DiffPreview | null;
  after: DiffPreview | null;
}
