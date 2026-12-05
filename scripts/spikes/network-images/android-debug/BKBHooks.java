package dev.bkb.network;

import android.util.Log;
import okhttp3.OkHttpClient;

// THROWAWAY SPIKE (BKB-224). Entry point of the call the transform inserts at the start of
// each builder's `build` method. Adds BKB's interceptor to an OkHttp builder once.
public final class BKBHooks {
  public static void beforeBuild(Object builder) {
    try {
      if (builder instanceof OkHttpClient.Builder) {
        hookOkHttp((OkHttpClient.Builder) builder);
      } else {
        Log.i("BKB", "SPIKE hook reached " + builder.getClass().getName());
      }
    } catch (Throwable error) {
      Log.i("BKB", "SPIKE hook failed " + error);
    }
  }

  private static void hookOkHttp(OkHttpClient.Builder builder) {
    int before = builder.interceptors().size();
    BKBNetworkInterceptor.addTo(builder, BKBNetworkModule.sink());
    boolean added = builder.interceptors().size() > before;
    Log.i("BKB", "SPIKE okhttp builder " + (added ? "hooked" : "already has the interceptor"));
  }
}
