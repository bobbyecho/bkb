package dev.bkb.network;

import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

// Versions of the detected image libraries, handed over by the build-time detection step
// (the `bkb-native-images.json` asset). Optional: an adapter reports a null version when nothing
// registered one. Only the four adapter ids are stored, so the map stays tiny.
final class BKBLibraryVersions {
  private static final int MAX_VERSION_LENGTH = 64;
  private static final ConcurrentHashMap<String, String> VERSIONS =
      new ConcurrentHashMap<String, String>();

  private BKBLibraryVersions() { }

  static void register(String id, String version) {
    if (!isAdapterId(id) || version == null || version.length() == 0) return;
    VERSIONS.put(id, BKBHeaders.cap(version, MAX_VERSION_LENGTH));
  }

  // Registers every adapter library the build-time asset lists. Safe to call again and with null.
  static void registerFromAsset(String assetJson) {
    for (Map.Entry<String, String> entry : BKBCoverage.assetVersions(assetJson).entrySet()) {
      register(entry.getKey(), entry.getValue());
    }
  }

  // The registered version, or null when unknown.
  static String version(String id) {
    return id == null ? null : VERSIONS.get(id);
  }

  // Forgets every version; the JVM tests share one process.
  static void clear() {
    VERSIONS.clear();
  }

  private static boolean isAdapterId(String id) {
    return "fresco".equals(id) || "glide".equals(id) || "coil".equals(id) || "picasso".equals(id);
  }
}
