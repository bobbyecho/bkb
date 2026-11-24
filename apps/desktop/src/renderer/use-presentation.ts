import { createViewState } from './use-view-state';
import { useSyncExternalStore, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { eventScopeSchema, parseJsonFrame } from '@bkb/protocol';
import type { EventScope } from '@bkb/protocol';
import { PresentationStore } from './presentation-store';
import { defaultConsolePreferences } from './presentation-schema';
import type { ConsolePreferences } from './presentation-schema';
const store = new PresentationStore({
  getItem: (key) => localStorage.getItem(key),
  setItem: (key, value) => localStorage.setItem(key, value),
});
export function usePresentation() {
  const state = useSyncExternalStore(store.subscribe, store.snapshot);
  return {
    ...state,
    update: (change: Parameters<typeof store.update>[0]): void => store.update(change),
  };
}
function logScope(serialized: string): EventScope | undefined {
  const parsed = eventScopeSchema.safeParse(parseJsonFrame(serialized));
  return parsed.success ? parsed.data : undefined;
}
function scopeKey(scope: EventScope): string {
  return JSON.stringify([
    scope.workspaceId,
    scope.layer,
    scope.metroEndpoint,
    scope.deviceId,
    scope.targetId,
  ]);
}
export type ConsoleState = ConsolePreferences & { selectedId: string };
const useSelectedEvent = createViewState<string>(() => '');

export function useConsolePreferences(
  scope: string,
): [ConsoleState, Dispatch<SetStateAction<ConsoleState>>] {
  const { preferences, update } = usePresentation();
  const parsed = logScope(scope);
  const key = parsed ? scopeKey(parsed) : '';
  const [localFilters, setLocalFilters] = useState(defaultConsolePreferences);
  const filters =
    preferences.logs.find((entry) => scopeKey(entry.scope) === key)?.filters ??
    (parsed ? defaultConsolePreferences : localFilters);
  // Selection survives tool navigation within this session (bounded, never persisted).
  const [selectedId, setSelectedId] = useSelectedEvent('console:' + (key || scope));
  const state = { ...filters, selectedId };
  const setState: Dispatch<SetStateAction<ConsoleState>> = (change) => {
    const next = typeof change === 'function' ? change(state) : change;
    setSelectedId(next.selectedId);
    const nextFilters = {
      query: next.query,
      level: next.level,
      sourceKind: next.sourceKind,
      channel: next.channel,
    };
    if (!parsed) {
      setLocalFilters(nextFilters);
      return;
    }
    if (JSON.stringify(filters) === JSON.stringify(nextFilters)) return;
    update((previous) => ({
      ...previous,
      logs: [
        ...previous.logs.filter((entry) => scopeKey(entry.scope) !== key),
        { scope: parsed, filters: nextFilters },
      ].slice(-32),
    }));
  };
  return [state, setState];
}
