package dev.bkb.network;

import java.util.Collection;
import java.util.LinkedHashSet;
import java.util.Set;

// Fresco, through its documented `RequestListener2` (Fresco 2.5.0 and newer) added with
// `ImagePipelineConfig.Builder.setRequestListener2s`. The older `RequestListener` set cannot be
// read back before it is replaced, and React Native registers its own there, so it is left alone.
// The listener reports the load's URL, the origin (loads served from a memory or disk cache made
// no HTTP request and are not reported), the resize options as target size and a failure. It
// gets no decoded size: Fresco's listeners do not expose one.
final class BKBFrescoAdapter extends BKBProxyAdapter {
  static final String LISTENER2 = "com.facebook.imagepipeline.listener.RequestListener2";
  private static final String[] NON_NETWORK_ORIGINS = {
    "memory_bitmap", "memory_encoded", "disk", "local"
  };

  BKBFrescoAdapter() {
    this(BKBLoadReporter.SYSTEM_CLOCK);
  }

  BKBFrescoAdapter(BKBLoadReporter.Clock clock) {
    super("fresco", clock);
  }

  @Override
  BKBAdapterStatus attach(Object builder, BKBLoadReporter reporter) {
    Class<?> listener2 = BKBReflect.classNamed(builder, LISTENER2);
    if (listener2 == null || !BKBReflect.has(builder, "setRequestListener2s", 1)) {
      return status(BKBAdapterStatus.NOT_HOOKED,
          "Fresco < 2.5: no documented way to add a request listener without replacing the app's");
    }
    boolean readable = BKBReflect.has(builder, "getRequestListener2s", 0);
    Set<Object> merged = new LinkedHashSet<Object>();
    Object existing = readable ? BKBReflect.call(builder, "getRequestListener2s") : null;
    if (existing instanceof Collection) merged.addAll((Collection<?>) existing);
    merged.add(BKBListener.proxyOf(listener2, new Fresco2Listener(reporter)));
    BKBReflect.callOrThrow(builder, "setRequestListener2s", merged);
    return status(BKBAdapterStatus.HOOKED, readable ? null
        : "Fresco < 3: a RequestListener2 set by the app on this builder is replaced");
  }

  private static final class Fresco2Listener extends BKBListener {
    private final BKBLoadReporter reporter;
    private final BKBInFlightLoads loads = new BKBInFlightLoads();

    Fresco2Listener(BKBLoadReporter reporter) {
      this.reporter = reporter;
    }

    @Override
    void onCall(String name, Object[] args) {
      if (args.length == 0) return;
      Object context = args[0];
      if (name.equals("onRequestStart")) {
        loads.start(BKBReflect.call(context, "getId"), reporter.now());
      } else if (name.equals("onRequestSuccess")) {
        finish(context, null);
      } else if (name.equals("onRequestFailure") && args.length > 1) {
        finish(context, String.valueOf(args[1]));
      } else if (name.equals("onRequestCancellation")) {
        loads.finish(BKBReflect.call(context, "getId"));
      }
    }

    private void finish(Object context, String error) {
      BKBInFlightLoads.Load started = loads.finish(BKBReflect.call(context, "getId"));
      if (started == null) return;
      if (error == null && !mayHaveUsedTheNetwork(context)) return;
      Object request = BKBReflect.call(context, "getImageRequest");
      Object uri = BKBReflect.call(request, "getSourceUri");
      if (uri == null) return;
      BKBImageLoad load = new BKBImageLoad(uri.toString(), started.startedAt, reporter.now());
      Object resize = BKBReflect.call(request, "getResizeOptions");
      if (resize != null) {
        load.target(BKBReflect.positiveInt(BKBReflect.field(resize, "width")),
            BKBReflect.positiveInt(BKBReflect.field(resize, "height")));
      }
      reporter.report(load.error(error));
    }

    // The origin extra names the cache that answered; absent or unknown counts as network.
    private static boolean mayHaveUsedTheNetwork(Object context) {
      Object origin = BKBReflect.call(context, "getExtra", "origin");
      if (!(origin instanceof String)) return true;
      for (String cached : NON_NETWORK_ORIGINS) if (cached.equals(origin)) return false;
      return true;
    }
  }
}
