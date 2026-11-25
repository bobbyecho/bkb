// A value of an app as BKB shows it: bounded text, or why it is not available.
// Re-renders and the state plugins share this shape; the desktop's ValueDiff displays it.
export const VALUE_PREVIEW_CHARACTERS = 256;

export type ValuePreview =
  | { status: 'available' | 'truncated'; format: 'javascript-preview'; text: string }
  | { status: 'unavailable' | 'omitted'; reason: string };
