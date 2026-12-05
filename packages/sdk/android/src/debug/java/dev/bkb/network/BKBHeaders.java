package dev.bkb.network;

import okhttp3.Headers;
import org.json.JSONException;
import org.json.JSONObject;

// Headers as a JSON object of strings, with the same caps as the JavaScript capture: at most 32
// names, 128 characters per name and 256 per value. Names are lower-case; repeated names are
// joined with ", ". Values are kept as sent (decision 0009).
final class BKBHeaders {
  static final int MAX_NAMES = 32;
  static final int MAX_NAME_LENGTH = 128;
  static final int MAX_VALUE_LENGTH = 256;

  private BKBHeaders() { }

  // Returns null when there is nothing to report.
  static JSONObject toJson(Headers headers) {
    JSONObject result = new JSONObject();
    try {
      for (int index = 0; index < headers.size(); index++) {
        String name = cap(headers.name(index), MAX_NAME_LENGTH).toLowerCase(java.util.Locale.ROOT);
        String existing = result.optString(name, null);
        if (existing == null && result.length() >= MAX_NAMES) continue;
        String value = existing == null ? headers.value(index) : existing + ", " + headers.value(index);
        result.put(name, cap(value, MAX_VALUE_LENGTH));
      }
    } catch (JSONException ignored) {
      return result.length() == 0 ? null : result;
    }
    return result.length() == 0 ? null : result;
  }

  static String cap(String value, int maxLength) {
    return value.length() <= maxLength ? value : value.substring(0, maxLength);
  }
}
