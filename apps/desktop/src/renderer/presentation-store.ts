import { parseJsonFrame } from '@bkb/protocol';
import { defaultPresentation, presentationSchema } from './presentation-schema';
import type { PresentationPreferences } from './presentation-schema';
export const PRESENTATION_KEY = 'bkb.presentation.v1';
const MAX_CHARACTERS = 65536;
interface PreferenceStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}
export class PresentationStore {
  private current = { preferences: defaultPresentation(), error: '' };
  private readonly listeners = new Set<() => void>();
  constructor(private readonly storage: PreferenceStorage) {
    try {
      const saved = storage.getItem(PRESENTATION_KEY);
      if (saved !== null) {
        if (saved.length > MAX_CHARACTERS)
          throw new Error('Presentation preferences exceed their size limit.');
        this.current.preferences = presentationSchema.parse(parseJsonFrame(saved));
      }
    } catch {
      this.current.error =
        'Could not restore view preferences. Defaults are active; choose a context or filter to save new preferences.';
    }
  }
  snapshot = (): typeof this.current => this.current;
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  update(change: (previous: PresentationPreferences) => PresentationPreferences): void {
    let next: PresentationPreferences;
    try {
      next = presentationSchema.parse(change(this.current.preferences));
    } catch {
      this.current = { ...this.current, error: 'View preferences are invalid and were not saved.' };
      this.emit();
      return;
    }
    if (JSON.stringify(next) === JSON.stringify(this.current.preferences)) return;
    let error = '';
    try {
      while (JSON.stringify(next).length > MAX_CHARACTERS && next.logs.length > 1)
        next.logs.shift();
      while (JSON.stringify(next).length > MAX_CHARACTERS && next.contexts.length > 1) {
        const oldest = next.contexts.findIndex((entry) => entry.workspaceId !== next.workspaceId);
        if (oldest < 0) break;
        next.contexts.splice(oldest, 1);
      }
      this.storage.setItem(PRESENTATION_KEY, JSON.stringify(next));
    } catch {
      error = 'View preferences could not be saved. Current choices apply only to this session.';
    }
    this.current = { preferences: next, error };
    this.emit();
  }
  private emit(): void {
    for (const listener of this.listeners) listener();
  }
}
