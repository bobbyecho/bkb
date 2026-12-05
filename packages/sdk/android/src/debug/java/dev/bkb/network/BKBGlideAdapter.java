package dev.bkb.network;

// Glide (4.9 and newer, including 5.x), through `GlideBuilder.addGlobalRequestListener`, which
// adds a listener next to the app's own. It covers expo-image and react-native-fast-image. Glide
// gives a global listener only the end of a load, so the span start is the end minus a fixed
// look-back (see LOOKBACK_MS); only loads whose data came from REMOTE are reported, because the
// other data sources made no HTTP request. A listener always returns false, so Glide goes on
// to the request's own listener and the target exactly as before.
final class BKBGlideAdapter extends BKBProxyAdapter {
  static final String LISTENER = "com.bumptech.glide.request.RequestListener";
  static final String SIZE_CALLBACK = "com.bumptech.glide.request.target.SizeReadyCallback";
  // The span start of a completion-only report: long enough to reach back to the HTTP request
  // of the same load, short enough not to reach a previous load of the same URL.
  static final long LOOKBACK_MS = 10000;

  BKBGlideAdapter() {
    this(BKBLoadReporter.SYSTEM_CLOCK);
  }

  BKBGlideAdapter(BKBLoadReporter.Clock clock) {
    super("glide", clock);
  }

  @Override
  BKBAdapterStatus attach(Object builder, BKBLoadReporter reporter) {
    if (!BKBReflect.has(builder, "addGlobalRequestListener", 1)) {
      return status(BKBAdapterStatus.NOT_HOOKED, "Glide < 4.9");
    }
    Class<?> listener = BKBReflect.classNamed(builder, LISTENER);
    if (listener == null) return status(BKBAdapterStatus.NOT_HOOKED, "Glide RequestListener not found");
    BKBReflect.callOrThrow(builder, "addGlobalRequestListener",
        BKBListener.proxyOf(listener, new GlideListener(reporter)));
    return status(BKBAdapterStatus.HOOKED, null);
  }

  // The URL a model stands for: a string, Uri or URL by toString, a GlideUrl by toStringUrl.
  static String urlOf(Object model) {
    if (model == null) return null;
    Object text = BKBReflect.has(model, "toStringUrl", 0)
        ? BKBReflect.call(model, "toStringUrl") : model.toString();
    return text instanceof String ? (String) text : null;
  }

  // The size the target asked for, when it answers at once (a laid-out view, or a target with a
  // fixed size). A target that answers later is not waited for; zero and Glide's SIZE_ORIGINAL
  // (a negative number) mean unknown.
  static int[] targetSizeOf(Object target) {
    if (target == null) return null;
    Class<?> callback = BKBReflect.classNamed(target, SIZE_CALLBACK);
    if (callback == null) return null;
    final int[] size = new int[2];
    BKBReflect.call(target, "getSize", BKBListener.proxyOf(callback, new BKBListener() {
      @Override
      void onCall(String name, Object[] args) {
        if (name.equals("onSizeReady") && args.length == 2) {
          size[0] = BKBReflect.positiveInt(args[0]);
          size[1] = BKBReflect.positiveInt(args[1]);
        }
      }
    }));
    return size[0] > 0 && size[1] > 0 ? size : null;
  }

  private static final class GlideListener extends BKBListener {
    private final BKBLoadReporter reporter;

    GlideListener(BKBLoadReporter reporter) {
      this.reporter = reporter;
    }

    @Override
    void onCall(String name, Object[] args) {
      if (name.equals("onLoadFailed") && args.length >= 2) {
        String url = urlOf(args[1]);
        Object cause = args[0];
        Object message = cause == null ? null : BKBReflect.call(cause, "getMessage");
        reporter.report(span(url).error(message instanceof String ? (String) message : "Load failed"));
      } else if (name.equals("onResourceReady") && args.length >= 4) {
        if (!(args[3] instanceof Enum) || !"REMOTE".equals(((Enum<?>) args[3]).name())) return;
        BKBImageLoad load = span(urlOf(args[1])).decoded(BKBBitmapFacts.decodedOf(args[0]));
        int[] target = targetSizeOf(args[2]);
        if (target != null) load.target(target[0], target[1]);
        reporter.report(load);
      }
    }

    private BKBImageLoad span(String url) {
      long now = reporter.now();
      return new BKBImageLoad(url, now - LOOKBACK_MS, now);
    }
  }
}
