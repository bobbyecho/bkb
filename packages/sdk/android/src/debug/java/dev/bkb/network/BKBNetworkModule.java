package dev.bkb.network;

import com.facebook.react.bridge.Promise;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactContextBaseJavaModule;
import com.facebook.react.bridge.ReactMethod;
import com.facebook.react.modules.core.DeviceEventManagerModule;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import org.json.JSONObject;

// The bridge half of the capture. JavaScript calls `start()` once it listens to `bkbNetwork`;
// from then on the interceptor's events go through a bounded queue and reach JavaScript as
// `{ batch: [...] }` (at most 20 items per emit, one emit every 50 ms).
public final class BKBNetworkModule extends ReactContextBaseJavaModule {
  private static volatile BKBNetworkModule owner;
  private static final BKBEventQueue QUEUE = new BKBEventQueue(new BKBEventQueue.BatchSink() {
    @Override
    public boolean emit(List<JSONObject> batch) {
      return emitBatch(batch);
    }
  });
  private static final BKBEventSink SINK = new BKBEventSink() {
    @Override
    public boolean isEnabled() {
      return owner != null;
    }

    @Override
    public void publish(JSONObject event) {
      QUEUE.offer(event);
    }
  };

  public BKBNetworkModule(ReactApplicationContext context) {
    super(context);
  }

  static BKBEventSink sink() {
    return SINK;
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
    QUEUE.start();
  }

  @ReactMethod
  public void stop() {
    if (owner != this) return;
    owner = null;
    QUEUE.stop();
  }

  // Events dropped because the queue was full or a batch could not be delivered, since the
  // process started. Coverage reports it.
  @ReactMethod
  public void getDroppedCount(Promise promise) {
    promise.resolve((double) QUEUE.droppedCount());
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

  private static boolean emitBatch(List<JSONObject> batch) {
    BKBNetworkModule current = owner;
    if (current == null || !current.getReactApplicationContext().hasActiveCatalystInstance()) return false;
    current.getReactApplicationContext()
        .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter.class)
        .emit("bkbNetwork", BKBBridgeJson.batch(batch));
    return true;
  }
}
