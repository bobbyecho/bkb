// Names that reach the desktop have a length limit; longer ones are cut, never rejected.
export function clip(text: string, max: number): string {
  return text.length > max ? text.slice(0, max - 1) + '…' : text;
}
