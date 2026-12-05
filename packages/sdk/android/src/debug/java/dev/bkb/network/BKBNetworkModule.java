package dev.bkb.network;

import com.facebook.react.bridge.Promise;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactContextBaseJavaModule;
import com.facebook.react.bridge.ReactMethod;
import com.facebook.react.modules.core.DeviceEventManagerModule;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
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

  private static final BKBCoverage.Probe CLASS_PROBE = new BKBCoverage.Probe() {
    @Override
    public boolean isPresent(String className) {
      try {
        Class.forName(className, false, BKBNetworkModule.class.getClassLoader());
        return true;
      } catch (Throwable absent) {
        return false;
      }
    }
  };

  public BKBNetworkModule(ReactApplicationContext context) {
    super(context);
  }

  // Hands the detected library versions to the adapters before the first image load, so every
  // `image-load` item names its library version.
  @Override
  public void initialize() {
    super.initialize();
    BKBLibraryVersions.registerFromAsset(readNativeImagesAsset());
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

  // Which image libraries are present and what is hooked for each (BKBCoverage). Resolves a map
  // `{ libraries: [{ id, version?, detected, state, reason }], okhttpHooked, okhttp?, dropped }`.
  @ReactMethod
  public void getCoverage(Promise promise) {
    try {
      String asset = readNativeImagesAsset();
      BKBLibraryVersions.registerFromAsset(asset);
      promise.resolve(BKBBridgeJson.map(BKBCoverage.build(
          asset, BKBHooks.isOkHttpHooked(), BKBHooks.reachedAdapters(),
          BKBAdapters.statuses(), CLASS_PROBE, QUEUE.droppedCount())));
    } catch (Throwable error) {
      promise.reject("bkb_coverage", String.valueOf(error));
    }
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

  // The plugin's build-time detection, or null when the plugin did not run.
  private String readNativeImagesAsset() {
    try {
      InputStream stream = getReactApplicationContext().getAssets().open("bkb-native-images.json");
      try {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        byte[] chunk = new byte[2048];
        int read;
        while ((read = stream.read(chunk)) > 0 && bytes.size() < 65536) bytes.write(chunk, 0, read);
        return bytes.toString("UTF-8");
      } finally {
        stream.close();
      }
    } catch (IOException missing) {
      return null;
    }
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
