package dev.bkb.network;

import com.facebook.react.bridge.Arguments;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactContextBaseJavaModule;
import com.facebook.react.bridge.ReactMethod;
import com.facebook.react.modules.core.DeviceEventManagerModule;
import java.util.Collections;
import java.util.Map;
import org.json.JSONObject;

public final class BKBNetworkModule extends ReactContextBaseJavaModule {
  private static final int MAX_EVENTS_PER_SECOND = 100;
  private static volatile BKBNetworkModule owner;
  private static long windowStarted;
  private static int emitted;
  public BKBNetworkModule(ReactApplicationContext context) {
    super(context);
  }
  @Override
  public String getName() {
    return "BKBNetwork";
  }
  @Override
  public Map<String, Object> getConstants() {
    // Explicit type arguments: Java 7 (the AGP 4.0 library default) does not infer them from the return type.
    return Collections.<String, Object>singletonMap("version", 1);
  }
  @ReactMethod
  public void start() {
    owner = this;
  }
  @ReactMethod
  public void stop() {
    if (owner == this) owner = null;
  }
  // Required by React Native's event-emitter contract; JS owns subscriptions.
  @ReactMethod
  public void addListener(String name) { }
  @ReactMethod
  public void removeListeners(double count) { }
  @Override
  public void invalidate() {
    stop();
    super.invalidate();
  }
  static boolean isEnabled() {
    return owner != null;
  }
  static synchronized void publish(JSONObject event) {
    BKBNetworkModule current = owner;
    if (current == null || !current.getReactApplicationContext().hasActiveCatalystInstance()) return;
    long now = android.os.SystemClock.elapsedRealtime();
    if (now - windowStarted >= 1000) {
      windowStarted = now;
      emitted = 0;
    }
    if (++emitted > MAX_EVENTS_PER_SECOND) return;
    try {
      current.getReactApplicationContext().getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter.class)
          .emit("bkbNetwork", Arguments.makeNativeMap(jsonMap(event)));
    } catch (RuntimeException ignored) { }
  }
  private static Map<String, Object> jsonMap(JSONObject event) {
    Map<String, Object> result = new java.util.HashMap<>();
    java.util.Iterator<String> keys = event.keys();
    while (keys.hasNext()) {
      String key = keys.next();
      result.put(key, event.opt(key));
    }
    return result;
  }
}
