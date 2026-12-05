package dev.bkb.network;

import java.util.LinkedHashMap;
import java.util.Map;

// Start times (and what is known so far) of the loads a listener has seen start but not finish.
// Bounded: at the capacity the oldest entry is forgotten, so loads that never finish (a cancelled
// request whose library sends no callback) cannot grow the map. Keys are compared with equals;
// use `identity` for library objects that must be told apart by instance.
final class BKBInFlightLoads {
  static final int CAPACITY = 256;

  static final class Load {
    final long startedAt;
    int targetWidth;
    int targetHeight;

    Load(long startedAt) {
      this.startedAt = startedAt;
    }
  }

  // Compares by instance. Holds the object strongly while it is in flight; eviction bounds that.
  static final class IdentityKey {
    private final Object target;

    IdentityKey(Object target) {
      this.target = target;
    }

    @Override
    public boolean equals(Object other) {
      return other instanceof IdentityKey && ((IdentityKey) other).target == target;
    }

    @Override
    public int hashCode() {
      return System.identityHashCode(target);
    }
  }

  private final Map<Object, Load> entries;

  BKBInFlightLoads() {
    this(CAPACITY);
  }

  BKBInFlightLoads(final int capacity) {
    entries = new LinkedHashMap<Object, Load>() {
      @Override
      protected boolean removeEldestEntry(Map.Entry<Object, Load> eldest) {
        return size() > capacity;
      }
    };
  }

  static Object identity(Object target) {
    return new IdentityKey(target);
  }

  // Starts tracking `key` (a null key is ignored) and returns it.
  Load start(Object key, long startedAt) {
    if (key == null) return null;
    Load entry = new Load(startedAt);
    synchronized (entries) {
      entries.put(key, entry);
    }
    return entry;
  }

  Load get(Object key) {
    synchronized (entries) {
      return key == null ? null : entries.get(key);
    }
  }

  // Stops tracking and returns the load, or null when the key is unknown.
  Load finish(Object key) {
    synchronized (entries) {
      return key == null ? null : entries.remove(key);
    }
  }

  int size() {
    synchronized (entries) {
      return entries.size();
    }
  }
}
