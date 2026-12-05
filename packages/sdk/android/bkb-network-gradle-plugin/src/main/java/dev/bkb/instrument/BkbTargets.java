package dev.bkb.instrument;

import java.util.LinkedHashMap;
import java.util.Map;

// The classes the transform rewrites and what it inserts into them. Everything else in the app
// and its libraries passes through untouched, so debug build time stays flat.
final class BkbTargets {
  static final String OKHTTP_CLIENT = "okhttp3.OkHttpClient";
  // The constructor, not Builder.build(): Coil 2's default client is `new OkHttpClient()`, which
  // never calls build() but always runs this constructor.
  static final String OKHTTP_CONSTRUCTOR = "(Lokhttp3/OkHttpClient$Builder;)V";

  // Builder class -> the id BKBHooks.adapterBuilder receives. The `build` method of each is hooked
  // whatever its descriptor (Glide's differs between 4.x and 5.x).
  private static final Map<String, String> ADAPTER_BUILDERS = new LinkedHashMap<String, String>();

  static {
    ADAPTER_BUILDERS.put("com.facebook.imagepipeline.core.ImagePipelineConfig$Builder", "fresco");
    ADAPTER_BUILDERS.put("com.bumptech.glide.GlideBuilder", "glide");
    ADAPTER_BUILDERS.put("coil.ImageLoader$Builder", "coil");
    ADAPTER_BUILDERS.put("coil3.ImageLoader$Builder", "coil");
    ADAPTER_BUILDERS.put("com.squareup.picasso.Picasso$Builder", "picasso");
  }

  private BkbTargets() { }

  static boolean isTarget(String className) {
    return OKHTTP_CLIENT.equals(className) || ADAPTER_BUILDERS.containsKey(className);
  }

  // The adapter id for a builder class, or null when it is not one.
  static String adapterId(String className) {
    return ADAPTER_BUILDERS.get(className);
  }
}
