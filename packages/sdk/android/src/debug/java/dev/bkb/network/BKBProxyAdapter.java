package dev.bkb.network;

import java.util.Collections;
import java.util.Map;
import java.util.WeakHashMap;

// Shared shell of the adapters: one install per builder (a second call on the same builder gets
// the first answer and adds nothing), one reporter per adapter so the rate cap covers every
// builder of the library, and a catch-all so a hook can never break the app.
abstract class BKBProxyAdapter implements BKBImageAdapter {
  private final String id;
  private final Map<Object, BKBAdapterStatus> installed =
      Collections.synchronizedMap(new WeakHashMap<Object, BKBAdapterStatus>());
  private final BKBLoadReporter.Clock clock;
  private BKBLoadReporter reporter;

  BKBProxyAdapter(String id, BKBLoadReporter.Clock clock) {
    this.id = id;
    this.clock = clock;
  }

  // Adds the listener to a builder and says what happened. May throw: install() turns it into
  // a degraded status.
  abstract BKBAdapterStatus attach(Object builder, BKBLoadReporter reporter);

  @Override
  public final String id() {
    return id;
  }

  @Override
  public final BKBAdapterStatus install(Object builder, BKBEventSink sink) {
    if (builder == null || sink == null) return status(BKBAdapterStatus.NOT_HOOKED, "no builder");
    synchronized (installed) {
      BKBAdapterStatus known = installed.get(builder);
      if (known != null) return known;
      BKBAdapterStatus result;
      try {
        result = attach(builder, reporterFor(sink));
      } catch (Throwable failure) {
        result = status(BKBAdapterStatus.DEGRADED, "hook failed: " + failure);
      }
      installed.put(builder, result);
      return result;
    }
  }

  // Image-load items refused by the rate cap so far.
  final long droppedLoads() {
    synchronized (installed) {
      return reporter == null ? 0 : reporter.dropped();
    }
  }

  final BKBAdapterStatus status(String state, String reason) {
    return new BKBAdapterStatus(id, BKBLibraryVersions.version(id), state, reason);
  }

  private BKBLoadReporter reporterFor(BKBEventSink sink) {
    if (reporter == null || reporter.sink != sink) {
      reporter = new BKBLoadReporter(id, BKBLibraryVersions.version(id), sink, clock);
    }
    return reporter;
  }
}
