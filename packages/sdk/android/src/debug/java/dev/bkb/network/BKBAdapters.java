package dev.bkb.network;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

// Registry of the adapters and the status each reported. The adapters are added in the phase 6
// and 7 work; until then no adapter is registered and nothing is hooked.
final class BKBAdapters {
  private static final List<BKBImageAdapter> ADAPTERS = new ArrayList<BKBImageAdapter>();
  private static final List<BKBAdapterStatus> STATUSES = new ArrayList<BKBAdapterStatus>();

  private BKBAdapters() { }

  // Called by BKBHooks for the inserted call (it passes the bridge sink). Never throws.
  static synchronized void install(String id, Object builder, BKBEventSink sink) {
    for (BKBImageAdapter adapter : ADAPTERS) {
      if (!adapter.id().equals(id)) continue;
      try {
        record(adapter.install(builder, sink));
      } catch (Throwable error) {
        record(new BKBAdapterStatus(id, null, BKBAdapterStatus.DEGRADED, String.valueOf(error)));
      }
      return;
    }
  }

  static synchronized List<BKBAdapterStatus> statuses() {
    return Collections.unmodifiableList(new ArrayList<BKBAdapterStatus>(STATUSES));
  }

  private static void record(BKBAdapterStatus status) {
    for (int index = 0; index < STATUSES.size(); index++) {
      if (STATUSES.get(index).id.equals(status.id)) {
        STATUSES.set(index, status);
        return;
      }
    }
    STATUSES.add(status);
  }
}
