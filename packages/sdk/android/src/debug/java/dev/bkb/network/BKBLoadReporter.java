package dev.bkb.network;

// Publishes the `image-load` items of one adapter. A cheap fixed-window cap (200 per second)
// keeps an image feed from flooding the bridge; what it refuses is counted, and the count reaches
// coverage through the adapter status. Thread-safe: libraries call listeners on any thread.
final class BKBLoadReporter {
  static final int MAX_PER_SECOND = 200;
  static final long WINDOW_MS = 1000;

  interface Clock {
    long nowMs();
  }

  static final Clock SYSTEM_CLOCK = new Clock() {
    @Override
    public long nowMs() {
      return System.currentTimeMillis();
    }
  };

  final BKBEventSink sink;
  private final String libraryId;
  private final String libraryVersion;
  private final Clock clock;
  private final Object lock = new Object();
  private boolean windowOpen;
  private long windowStart;
  private int inWindow;
  private long dropped;

  BKBLoadReporter(String libraryId, String libraryVersion, BKBEventSink sink, Clock clock) {
    this.libraryId = libraryId;
    this.libraryVersion = libraryVersion;
    this.sink = sink;
    this.clock = clock;
  }

  // Returns true when the item was handed to the sink. Items without a network URL, with a
  // reversed time span or while the sink is off are ignored and not counted; the cap counts.
  boolean report(BKBImageLoad load) {
    if (!sink.isEnabled() || !BKBImageLoad.isNetworkUrl(load.url) || load.endedAt < load.startedAt) {
      return false;
    }
    if (!admit()) return false;
    String version = libraryVersion != null ? libraryVersion : BKBLibraryVersions.version(libraryId);
    sink.publish(load.toJson(libraryId, version));
    return true;
  }

  // The adapters read time here, so one clock stamps the starts, the ends and the rate window.
  long now() {
    return clock.nowMs();
  }

  long dropped() {
    synchronized (lock) {
      return dropped;
    }
  }

  private boolean admit() {
    long now = clock.nowMs();
    synchronized (lock) {
      if (!windowOpen || now - windowStart >= WINDOW_MS || now < windowStart) {
        windowOpen = true;
        windowStart = now;
        inWindow = 0;
      }
      if (inWindow >= MAX_PER_SECOND) {
        dropped++;
        return false;
      }
      inWindow++;
      return true;
    }
  }
}
