package dev.bkb.network;

import android.util.Log;
import okhttp3.Interceptor;
import okhttp3.OkHttpClient;

// THROWAWAY SPIKE (BKB-224). Entry point of the call the transform inserts at the start of
// the OkHttp client constructor and of the other builders' `build` methods. Adds BKB's
// interceptor to an OkHttp builder once.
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
    for (Interceptor existing : builder.interceptors()) {
      if (existing instanceof BKBNetworkInterceptor) {
        Log.i("BKB", "SPIKE okhttp builder already has the interceptor");
        return;
      }
    }
    builder.addInterceptor(new BKBNetworkInterceptor());
    Log.i("BKB", "SPIKE okhttp builder hooked");
  }
}
