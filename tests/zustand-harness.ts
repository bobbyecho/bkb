// The plugin keeps its stores and its events on the global object; tests start from nothing.
export function resetStateStoreHub(): void {
  for (const key of ['__BKB_STATE_STORES_V1__', '__BKB_STATE_STORE_UPDATES_V1__'])
    Reflect.deleteProperty(globalThis, key);
}
