package dev.bkb.network;

import org.json.JSONObject;

// One finished image load as an adapter saw it, and its `image-load` bridge item (plan section
// 5.1). Unknown values stay unset and are left out of the JSON: nothing is ever sent as zero.
final class BKBImageLoad {
  static final int MAX_ERROR_LENGTH = 512;

  final String url;
  final long startedAt;
  final long endedAt;
  private int targetWidth;
  private int targetHeight;
  private int decodedWidth;
  private int decodedHeight;
  private long decodedBytes = -1;
  private String error;

  BKBImageLoad(String url, long startedAt, long endedAt) {
    this.url = url;
    this.startedAt = startedAt;
    this.endedAt = endedAt;
  }

  // Both sides must be positive; otherwise the size stays unknown.
  BKBImageLoad target(int width, int height) {
    if (width > 0 && height > 0) {
      targetWidth = width;
      targetHeight = height;
    }
    return this;
  }

  // Needs all three values: the wire format has no decoded size without its byte count.
  BKBImageLoad decoded(long[] facts) {
    if (facts != null && facts[0] > 0 && facts[1] > 0 && facts[2] >= 0) {
      decodedWidth = (int) facts[0];
      decodedHeight = (int) facts[1];
      decodedBytes = facts[2];
    }
    return this;
  }

  BKBImageLoad error(String message) {
    if (message != null && message.length() > 0) error = BKBHeaders.cap(message, MAX_ERROR_LENGTH);
    return this;
  }

  // Only a network URL can match an HTTP row, and the interceptor reports it capped the same way.
  static boolean isNetworkUrl(String url) {
    return url != null && (url.startsWith("http://") || url.startsWith("https://"));
  }

  JSONObject toJson(String libraryId, String libraryVersion) {
    JSONObject item = new JSONObject();
    BKBNetworkExchange.put(item, "kind", "image-load");
    BKBNetworkExchange.put(item, "url", BKBHeaders.cap(url, BKBNetworkExchange.MAX_URL_LENGTH));
    BKBNetworkExchange.put(item, "startedAt", startedAt);
    BKBNetworkExchange.put(item, "endedAt", endedAt);
    JSONObject library = new JSONObject();
    BKBNetworkExchange.put(library, "id", libraryId);
    BKBNetworkExchange.put(library, "version", libraryVersion);
    BKBNetworkExchange.put(item, "library", library);
    if (targetWidth > 0) BKBNetworkExchange.put(item, "target", size(targetWidth, targetHeight));
    if (decodedBytes >= 0) {
      JSONObject decoded = size(decodedWidth, decodedHeight);
      BKBNetworkExchange.put(decoded, "bytes", decodedBytes);
      BKBNetworkExchange.put(item, "decoded", decoded);
    }
    BKBNetworkExchange.put(item, "error", error);
    return item;
  }

  private static JSONObject size(int width, int height) {
    JSONObject size = new JSONObject();
    BKBNetworkExchange.put(size, "width", width);
    BKBNetworkExchange.put(size, "height", height);
    return size;
  }
}
