package dev.bkb.network;

import com.facebook.react.bridge.Arguments;
import com.facebook.react.bridge.WritableArray;
import com.facebook.react.bridge.WritableMap;
import java.util.Iterator;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

// Turns event JSON into React Native bridge values. Numbers cross as doubles (or ints); null and
// unknown values are skipped, so the JavaScript side only sees what is known.
final class BKBBridgeJson {
  private BKBBridgeJson() { }

  static WritableMap batch(List<JSONObject> items) {
    WritableArray array = Arguments.createArray();
    for (JSONObject item : items) array.pushMap(toMap(item));
    WritableMap payload = Arguments.createMap();
    payload.putArray("batch", array);
    return payload;
  }

  // One object as a bridge map (the coverage report).
  static WritableMap map(JSONObject object) {
    return toMap(object);
  }

  private static WritableMap toMap(JSONObject object) {
    WritableMap map = Arguments.createMap();
    Iterator<String> keys = object.keys();
    while (keys.hasNext()) {
      String key = keys.next();
      putValue(map, key, object.opt(key));
    }
    return map;
  }

  private static WritableArray toArray(JSONArray values) {
    WritableArray array = Arguments.createArray();
    for (int index = 0; index < values.length(); index++) {
      Object value = values.opt(index);
      if (value instanceof JSONObject) array.pushMap(toMap((JSONObject) value));
      else if (value instanceof String) array.pushString((String) value);
    }
    return array;
  }

  private static void putValue(WritableMap map, String key, Object value) {
    if (value instanceof String) map.putString(key, (String) value);
    else if (value instanceof Boolean) map.putBoolean(key, ((Boolean) value).booleanValue());
    else if (value instanceof Integer) map.putInt(key, ((Integer) value).intValue());
    else if (value instanceof Number) map.putDouble(key, ((Number) value).doubleValue());
    else if (value instanceof JSONObject) map.putMap(key, toMap((JSONObject) value));
    else if (value instanceof JSONArray) map.putArray(key, toArray((JSONArray) value));
  }
}
