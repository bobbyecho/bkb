package dev.bkb.network;

import android.util.Log;
import okhttp3.OkHttpClient;

// THROWAWAY SPIKE (BKB-224, extended for BKB-230 and BKB-231). Entry point of the call the
// prototype transform inserts at the start of each builder's `build` method. It stands in for the
// real BKBHooks of phase 5: it adds BKB's interceptor to an OkHttp builder once and routes the
// image library builders to `adapterBuilder(id, builder)`, the call shape the adapters rely on.
public final class BKBHooks {
  public static void beforeBuild(Object builder) {
    try {
      if (builder instanceof OkHttpClient.Builder) {
        hookOkHttp((OkHttpClient.Builder) builder);
        return;
      }
      String id = adapterIdOf(builder.getClass().getName());
      if (id == null) Log.i("BKB", "SPIKE hook reached " + builder.getClass().getName());
      else adapterBuilder(id, builder);
    } catch (Throwable error) {
      Log.i("BKB", "SPIKE hook failed " + error);
    }
  }

  // The shape the real BKBHooks has to provide: BKBAdapters.install(id, builder, sink).
  public static void adapterBuilder(String id, Object builder) {
    BKBAdapters.install(id, builder, BKBNetworkModule.sink());
    for (BKBAdapterStatus status : BKBAdapters.statuses()) {
      if (status.id.equals(id)) {
        Log.i("BKB", "ADAPTER " + id + " " + status.state + " reason=" + status.reason);
      }
    }
  }

  private static String adapterIdOf(String builderClass) {
    if (builderClass.equals("com.facebook.imagepipeline.core.ImagePipelineConfig$Builder")) return "fresco";
    if (builderClass.equals("com.bumptech.glide.GlideBuilder")) return "glide";
    if (builderClass.equals("coil.ImageLoader$Builder")) return "coil";
    if (builderClass.equals("coil3.ImageLoader$Builder")) return "coil";
    if (builderClass.equals("com.squareup.picasso.Picasso$Builder")) return "picasso";
    return null;
  }

  private static void hookOkHttp(OkHttpClient.Builder builder) {
    int before = builder.interceptors().size();
    BKBNetworkInterceptor.addTo(builder, BKBNetworkModule.sink());
    boolean added = builder.interceptors().size() > before;
    Log.i("BKB", "SPIKE okhttp builder " + (added ? "hooked" : "already has the interceptor"));
  }
}
