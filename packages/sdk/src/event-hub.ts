// Where a plugin's events wait until BKB listens. The app starts before BKB connects, so events
// made early are kept (the newest ones) and handed to the first listener.

export interface EventHub<E> {
  publish: (event: E) => void;
  // Listens to every event. Events made before the first listener are delivered first.
  subscribe: (listener: (event: E) => void) => () => void;
  // How many early events were dropped because the backlog was full.
  droppedCount: () => number;
}

interface HubState<E> {
  listeners: Set<(event: E) => void>;
  backlog: E[];
  dropped: number;
}

declare const global: Record<string, unknown>;

// The state lives on the global object under `key`, not in the module: Metro can load a package
// once for the project's own import and once for the registration, and both must share it.
export function createEventHub<E>(key: string, backlogLimit = 200): EventHub<E> {
  function state(): HubState<E> {
    const existing = global[key] as HubState<E> | undefined;
    if (existing) return existing;
    const created: HubState<E> = { listeners: new Set(), backlog: [], dropped: 0 };
    global[key] = created;
    return created;
  }
  return {
    publish(event) {
      const hub = state();
      if (!hub.listeners.size) {
        hub.backlog.push(event);
        if (hub.backlog.length > backlogLimit) {
          hub.backlog.shift();
          hub.dropped += 1;
        }
        return;
      }
      for (const listener of [...hub.listeners]) {
        try {
          listener(event);
        } catch {
          /* A failing listener must not interrupt the application. */
        }
      }
    },
    subscribe(listener) {
      const hub = state();
      hub.listeners.add(listener);
      for (const event of hub.backlog.splice(0)) listener(event);
      return () => {
        hub.listeners.delete(listener);
      };
    },
    droppedCount: () => state().dropped,
  };
}
