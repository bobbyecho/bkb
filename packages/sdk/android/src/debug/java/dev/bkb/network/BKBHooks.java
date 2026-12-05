package dev.bkb.network;

import java.util.HashSet;
import java.util.Set;
import okhttp3.OkHttpClient;

// The entry points of the calls BKB's Gradle plugin inserts into debug builds (public: the calls
// sit in OkHttp's and the image libraries' own packages). Each method catches everything, so a
// failed hook can never break the app or its image loading, and runs again harmlessly.
//
// It also remembers what really ran, so coverage never claims more than was observed.
public final class BKBHooks {
  private static final Object LOCK = new Object();
  private static final Set<String> REACHED = new HashSet<String>();
  private static volatile boolean okHttpHooked;

  private BKBHooks() { }

  // Inserted at the start of `OkHttpClient(OkHttpClient.Builder)`: every client gets the
  // interceptor once, however it was built.
  public static void okHttpClientBuilder(Object builder) {
    try {
      if (!(builder instanceof OkHttpClient.Builder)) return;
      BKBNetworkInterceptor.addTo((OkHttpClient.Builder) builder, BKBNetworkModule.sink());
      okHttpHooked = true;
    } catch (Throwable ignored) {
      // Nothing to report from inside someone else's constructor.
    }
  }

  // Inserted at the start of an image library builder's `build` method (id: fresco, glide, coil
  // or picasso). The adapter registry decides what to do with the builder.
  public static void adapterBuilder(String adapterId, Object builder) {
    try {
      synchronized (LOCK) {
        REACHED.add(adapterId);
      }
      BKBAdapters.install(adapterId, builder, BKBNetworkModule.sink());
    } catch (Throwable ignored) {
      // The registry records its own failures; an error here must not reach the app.
    }
  }

  // True once the OkHttp constructor hook has added (or found) the interceptor on a builder.
  static boolean isOkHttpHooked() {
    return okHttpHooked;
  }

  // The libraries whose inserted call has run, as a snapshot.
  static Set<String> reachedAdapters() {
    synchronized (LOCK) {
      return new HashSet<String>(REACHED);
    }
  }
}
