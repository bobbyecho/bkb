package dev.bkb.network;

// Picasso 2.x. Its builder takes one `Picasso.Listener` that only hears about failures
// (`onImageLoadFailed`) and Picasso has no documented hook that says where a successful load came
// from, so this adapter is `degraded` by design: failures are reported, everything else stays at
// OkHttp level. The builder refuses a second listener with an IllegalStateException; when the
// app already set one, BKB does not replace it and reports plain OkHttp level.
final class BKBPicassoAdapter extends BKBProxyAdapter {
  static final String LISTENER = "com.squareup.picasso.Picasso$Listener";
  static final long LOOKBACK_MS = BKBGlideAdapter.LOOKBACK_MS;

  BKBPicassoAdapter() {
    this(BKBLoadReporter.SYSTEM_CLOCK);
  }

  BKBPicassoAdapter(BKBLoadReporter.Clock clock) {
    super("picasso", clock);
  }

  @Override
  BKBAdapterStatus attach(Object builder, BKBLoadReporter reporter) {
    Class<?> listener = BKBReflect.classNamed(builder, LISTENER);
    if (listener == null || !BKBReflect.has(builder, "listener", 1)) {
      return status(BKBAdapterStatus.DEGRADED, "Picasso: OkHttp level only");
    }
    try {
      BKBReflect.callOrThrow(builder, "listener",
          BKBListener.proxyOf(listener, new PicassoListener(reporter)));
    } catch (IllegalStateException alreadySet) {
      return status(BKBAdapterStatus.DEGRADED, "Picasso: OkHttp level only (the app set its own listener)");
    }
    return status(BKBAdapterStatus.DEGRADED, "Picasso: failures reported, OkHttp level for the rest");
  }

  private static final class PicassoListener extends BKBListener {
    private final BKBLoadReporter reporter;

    PicassoListener(BKBLoadReporter reporter) {
      this.reporter = reporter;
    }

    @Override
    void onCall(String name, Object[] args) {
      if (!name.equals("onImageLoadFailed") || args.length < 3 || args[1] == null) return;
      long now = reporter.now();
      String error = args[2] == null ? "Load failed" : args[2].toString();
      reporter.report(new BKBImageLoad(args[1].toString(), now - LOOKBACK_MS, now).error(error));
    }
  }
}
