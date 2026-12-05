package dev.bkb.instrument;

// Renders `bkb-native-images.json`, the build-time half of image library detection:
// {"libraries":[{"id","version","artifact"}],"okhttp":"<version>"}. The runtime reads it as an
// Android asset (BKBCoverage) and never trusts it over what its own probes see.
final class BkbNativeImagesJson {
  static final String FILE_NAME = "bkb-native-images.json";

  private BkbNativeImagesJson() { }

  static String render(BkbDependencyScan.Result result) {
    StringBuilder json = new StringBuilder("{\"libraries\":[");
    boolean first = true;
    for (BkbDependencyScan.Library library : result.libraries) {
      if (!first) json.append(',');
      first = false;
      json.append("{\"id\":").append(quote(library.id))
          .append(",\"version\":").append(quote(library.version))
          .append(",\"artifact\":").append(quote(library.artifact)).append('}');
    }
    json.append(']');
    if (result.okhttpVersion != null) json.append(",\"okhttp\":").append(quote(result.okhttpVersion));
    return json.append("}\n").toString();
  }

  private static String quote(String text) {
    StringBuilder out = new StringBuilder("\"");
    for (int index = 0; index < text.length(); index++) {
      char c = text.charAt(index);
      if (c == '"' || c == '\\') out.append('\\').append(c);
      else if (c < 0x20) out.append(String.format("\\u%04x", (int) c));
      else out.append(c);
    }
    return out.append('"').toString();
  }
}
