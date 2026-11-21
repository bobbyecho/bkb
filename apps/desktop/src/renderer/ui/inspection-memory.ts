export interface InspectionMemory {
  ratio: number;
  listTop: number;
  detailTop: number;
  detailId: string;
  focusKey: string;
}
const entries = new Map<string, InspectionMemory>();
export function inspectionMemory(scope: string): InspectionMemory {
  const existing = entries.get(scope);
  if (existing) {
    entries.delete(scope);
    entries.set(scope, existing);
    return existing;
  }
  const memory = { ratio: 60, listTop: 0, detailTop: 0, detailId: '', focusKey: '' };
  entries.set(scope, memory);
  while (entries.size > 64) {
    const oldest = entries.keys().next().value;
    if (oldest === undefined) break;
    entries.delete(oldest);
  }
  return memory;
}
export function clampPaneRatio(value: number): number {
  return Math.max(35, Math.min(65, value));
}
