package dev.bkb.network;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;

// Registry of the adapters and the status each reported.
final class BKBAdapters {
  private static final List<BKBImageAdapter> ADAPTERS = Collections.unmodifiableList(
      Arrays.<BKBImageAdapter>asList(
          new BKBFrescoAdapter(), new BKBGlideAdapter(), new BKBCoilAdapter(), new BKBPicassoAdapter()));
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

  // The recorded statuses; a hooked adapter that refused image-load items over its rate cap says
  // how many in the reason.
  static synchronized List<BKBAdapterStatus> statuses() {
    List<BKBAdapterStatus> current = new ArrayList<BKBAdapterStatus>();
    for (BKBAdapterStatus status : STATUSES) current.add(withDrops(status));
    return Collections.unmodifiableList(current);
  }

  private static BKBAdapterStatus withDrops(BKBAdapterStatus status) {
    for (BKBImageAdapter adapter : ADAPTERS) {
      if (!adapter.id().equals(status.id) || !(adapter instanceof BKBProxyAdapter)) continue;
      long dropped = ((BKBProxyAdapter) adapter).droppedLoads();
      if (dropped == 0) return status;
      String note = dropped + " image-load events dropped by the rate cap";
      String reason = status.reason == null ? note : status.reason + "; " + note;
      return new BKBAdapterStatus(status.id, status.version, status.state, reason);
    }
    return status;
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
