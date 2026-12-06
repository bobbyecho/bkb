package dev.bkb.network;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

// What the app reports about image library coverage: one entry per library that is present, with
// a state that says only what was observed.
//
//   hooked      the adapter reported success, or (Picasso) the OkHttp constructor hook ran
//   degraded    the build hook ran but the adapter failed or reported nothing
//   not-hooked  nothing ran for the library; the reason says what to do
//
// Presence comes from the build-time asset (versions) and from class probes (what is really on
// the class path). Pure Java apart from the probe, so it is unit tested on the JVM.
final class BKBCoverage {
  static final String FIX =
      "The BKB Gradle plugin did not run. React Native CLI: run `npx @bkbdev/cli init` or add"
      + " `apply from: \"../../node_modules/@bkbdev/core/android/bkb-instrument.gradle\"` to"
      + " android/app/build.gradle (needs Android Gradle Plugin 7.2 or newer), then rebuild."
      + " Expo: rebuild the development client.";
  static final String OKHTTP_ONLY = "OkHttp level only";
  static final int MAX_REASON = 300;

  // Which class proves a library is on the class path; `okHttpLevel` libraries have no adapter
  // hook and are captured through the OkHttp client alone.
  private static final String[][] LIBRARIES = {
    {"fresco", "com.facebook.imagepipeline.core.ImagePipelineConfig", "false"},
    {"glide", "com.bumptech.glide.Glide", "false"},
    {"coil", "coil.ImageLoader", "false"},
    {"coil", "coil3.ImageLoader", "false"},
    {"picasso", "com.squareup.picasso.Picasso", "true"},
  };

  interface Probe {
    boolean isPresent(String className);
  }

  private BKBCoverage() { }

  // `assetJson` is bkb-native-images.json (null when the plugin did not generate it).
  static JSONObject build(
      String assetJson, boolean okHttpHooked, Set<String> reached, List<BKBAdapterStatus> statuses,
      Probe probe, long dropped) throws JSONException {
    Map<String, String> versions = assetVersions(assetJson);
    JSONArray libraries = new JSONArray();
    Map<String, Boolean> seen = new HashMap<String, Boolean>();
    for (String[] library : LIBRARIES) {
      String id = library[0];
      if (seen.containsKey(id)) continue;
      BKBAdapterStatus status = statusOf(statuses, id);
      boolean present = versions.containsKey(id) || status != null || probe.isPresent(library[1]);
      if (!present) continue;
      seen.put(id, Boolean.TRUE);
      String version = versions.get(id) != null ? versions.get(id) : status == null ? null : status.version;
      libraries.put(entry(id, version, state("true".equals(library[2]), okHttpHooked, reached.contains(id), status)));
    }
    return new JSONObject().put("libraries", libraries).put("okhttpHooked", okHttpHooked)
        .put("okhttp", versions.get("okhttp")).put("dropped", dropped);
  }

  private static String[] state(
      boolean okHttpLevel, boolean okHttpHooked, boolean reached,
      BKBAdapterStatus status) {
    if (status != null) return new String[] {status.state, bounded(status.reason)};
    if (okHttpLevel) {
      if (okHttpHooked) return new String[] {BKBAdapterStatus.HOOKED, OKHTTP_ONLY};
      return new String[] {BKBAdapterStatus.NOT_HOOKED, FIX};
    }
    if (reached) {
      String note = "The build hook ran but the adapter reported nothing.";
      return new String[] {BKBAdapterStatus.DEGRADED, okHttpHooked ? note + " " + OKHTTP_ONLY + "." : note};
    }
    if (okHttpHooked) {
      return new String[] {BKBAdapterStatus.NOT_HOOKED,
          "The library has not built its loader in this run yet. It is hooked when the app first"
              + " loads an image with it."};
    }
    return new String[] {BKBAdapterStatus.NOT_HOOKED, FIX};
  }

  private static JSONObject entry(String id, String version, String[] state) throws JSONException {
    JSONObject entry = new JSONObject().put("id", id);
    if (version != null) entry.put("version", version);
    return entry.put("detected", true).put("state", state[0]).put("reason", state[1]);
  }

  private static BKBAdapterStatus statusOf(List<BKBAdapterStatus> statuses, String id) {
    for (BKBAdapterStatus status : statuses) if (status.id.equals(id)) return status;
    return null;
  }

  // library id (and "okhttp") -> version, from the build-time asset. A missing or unreadable
  // asset gives an empty map: presence then comes from the probes alone.
  static Map<String, String> assetVersions(String assetJson) {
    Map<String, String> versions = new HashMap<String, String>();
    if (assetJson == null) return versions;
    try {
      JSONObject asset = new JSONObject(assetJson);
      JSONArray libraries = asset.optJSONArray("libraries");
      for (int index = 0; libraries != null && index < libraries.length(); index++) {
        JSONObject library = libraries.optJSONObject(index);
        if (library != null && library.optString("id").length() > 0) {
          versions.put(library.optString("id"), library.optString("version", null));
        }
      }
      if (asset.has("okhttp")) versions.put("okhttp", asset.optString("okhttp", null));
    } catch (JSONException ignored) {
      // Treated as absent.
    }
    return versions;
  }

  private static String bounded(String reason) {
    if (reason == null || reason.length() == 0) return "";
    return reason.length() <= MAX_REASON ? reason : reason.substring(0, MAX_REASON);
  }
}
