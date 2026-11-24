// A short, safe description of whatever a query or mutation failed with. Never `[object Object]`.
export function describeError(error: unknown): string | null {
  if (error === null || error === undefined) return null;
  if (error instanceof Error) return error.message.slice(0, 200);
  if (typeof error === 'string') return error.slice(0, 200);
  return 'Unknown error';
}
