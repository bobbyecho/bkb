// A value of an app as BKB shows it: bounded text, withheld on purpose, or not available.
// Re-renders and the state plugins share this shape; the desktop's ValueDiff displays it.
export const VALUE_PREVIEW_CHARACTERS = 256;

export type ValuePreview =
  | { status: 'available' | 'truncated'; format: 'javascript-preview'; text: string }
  | { status: 'redacted' }
  | { status: 'unavailable' | 'omitted'; reason: string };
