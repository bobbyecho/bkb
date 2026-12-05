package dev.bkb.network;

// JVM-test stand-in for the real bridge module (which needs React Native): it only has to give
// BKBHooks the event sink, which tests can replace.
public final class BKBNetworkModule {
  private static volatile BKBEventSink sink = new BKBEventSink() {
    @Override
    public boolean isEnabled() {
      return false;
    }

    @Override
    public void publish(org.json.JSONObject event) { }
  };

  private BKBNetworkModule() { }

  static BKBEventSink sink() {
    return sink;
  }

  static void useSink(BKBEventSink replacement) {
    sink = replacement;
  }
}
