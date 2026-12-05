package dev.bkb.network;

// Coil 2, through `ImageLoader.Builder.eventListener` with a Proxy over the `EventListener`
// interface. It reports the URL, the size Coil resolved for the request (`resolveSizeEnd`), the
// decoded bitmap's size and allocation bytes, and failures; only loads whose data source is
// NETWORK are reported. Coil keeps a single event listener per builder and offers no getter, so
// an EventListener the app set itself on the same builder is replaced. Coil 3's EventListener is
// an abstract class, which a Proxy cannot implement: it stays at OkHttp level (degraded).
final class BKBCoilAdapter extends BKBProxyAdapter {
  static final String EVENT_LISTENER = "coil.EventListener";

  BKBCoilAdapter() {
    this(BKBLoadReporter.SYSTEM_CLOCK);
  }

  BKBCoilAdapter(BKBLoadReporter.Clock clock) {
    super("coil", clock);
  }

  @Override
  BKBAdapterStatus attach(Object builder, BKBLoadReporter reporter) {
    if (builder.getClass().getName().startsWith("coil3.")) {
      return status(BKBAdapterStatus.DEGRADED, "Coil 3: OkHttp level only");
    }
    Class<?> listener = BKBReflect.classNamed(builder, EVENT_LISTENER);
    if (listener == null || !BKBReflect.has(builder, "eventListener", 1)) {
      return status(BKBAdapterStatus.NOT_HOOKED, "Coil EventListener interface not found");
    }
    BKBReflect.callOrThrow(builder, "eventListener",
        BKBListener.proxyOf(listener, new CoilListener(reporter)));
    return status(BKBAdapterStatus.HOOKED, null);
  }

  private static final class CoilListener extends BKBListener {
    private final BKBLoadReporter reporter;
    private final BKBInFlightLoads loads = new BKBInFlightLoads();

    CoilListener(BKBLoadReporter reporter) {
      this.reporter = reporter;
    }

    @Override
    void onCall(String name, Object[] args) {
      if (args.length == 0) return;
      Object key = BKBInFlightLoads.identity(args[0]);
      if (name.equals("onStart")) {
        loads.start(key, reporter.now());
      } else if (name.equals("resolveSizeEnd") && args.length == 2) {
        recordTarget(key, args[1]);
      } else if (name.equals("onCancel")) {
        loads.finish(key);
      } else if (name.equals("onSuccess") && args.length == 2) {
        succeeded(key, args[0], args[1]);
      } else if (name.equals("onError") && args.length == 2) {
        failed(key, args[0], args[1]);
      }
    }

    // Coil's Size holds a Dimension per side; only a Pixels dimension has a pixel count.
    private void recordTarget(Object key, Object size) {
      BKBInFlightLoads.Load entry = loads.get(key);
      if (entry == null) return;
      entry.targetWidth = BKBReflect.positiveInt(pixelsOf(BKBReflect.call(size, "getWidth")));
      entry.targetHeight = BKBReflect.positiveInt(pixelsOf(BKBReflect.call(size, "getHeight")));
    }

    private static Object pixelsOf(Object dimension) {
      return BKBReflect.call(dimension, "getPx");
    }

    private void succeeded(Object key, Object request, Object result) {
      BKBInFlightLoads.Load started = loads.finish(key);
      if (started == null) return;
      Object source = BKBReflect.call(result, "getDataSource");
      if (source instanceof Enum && !"NETWORK".equals(((Enum<?>) source).name())) return;
      BKBImageLoad load = load(request, started)
          .decoded(BKBBitmapFacts.decodedOf(BKBReflect.call(result, "getDrawable")));
      reporter.report(load);
    }

    private void failed(Object key, Object request, Object result) {
      BKBInFlightLoads.Load started = loads.finish(key);
      if (started == null) return;
      Object cause = BKBReflect.call(result, "getThrowable");
      reporter.report(load(request, started).error(cause == null ? "Load failed" : cause.toString()));
    }

    private BKBImageLoad load(Object request, BKBInFlightLoads.Load started) {
      Object data = BKBReflect.call(request, "getData");
      String url = data == null ? null : data.toString();
      return new BKBImageLoad(url, started.startedAt, reporter.now())
          .target(started.targetWidth, started.targetHeight);
    }
  }
}
