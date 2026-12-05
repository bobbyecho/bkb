package dev.bkb.network;

import java.util.Locale;
import org.json.JSONException;
import org.json.JSONObject;

// The `image` object of an end event: what the content type and the first bytes say about the
// image. Anything unknown is left out, never zero.
final class BKBImageDetails {
  private BKBImageDetails() { }

  static boolean isImageType(String contentType) {
    return contentType != null && contentType.trim().toLowerCase(Locale.ROOT).startsWith("image/");
  }

  // "image/png; charset=x" becomes "image/png".
  static String mimeOf(String contentType) {
    if (contentType == null) return null;
    int end = contentType.indexOf(';');
    return (end < 0 ? contentType : contentType.substring(0, end)).trim().toLowerCase(Locale.ROOT);
  }

  // `facts` may be null (no bytes were captured or the header is not recognised).
  static JSONObject toJson(String mime, BKBImageProbe.Facts facts) {
    JSONObject image = new JSONObject();
    try {
      if (mime != null && mime.length() > 0) image.put("mime", mime);
      image.put("format", facts != null ? facts.format : formatOfMime(mime));
      if (facts == null) return image;
      if (facts.width != null) image.put("width", facts.width.intValue());
      if (facts.height != null) image.put("height", facts.height.intValue());
      if (facts.animated != null) image.put("animated", facts.animated.booleanValue());
      if (facts.hasAlpha != null) image.put("hasAlpha", facts.hasAlpha.booleanValue());
    } catch (JSONException ignored) {
      return image;
    }
    return image;
  }

  static String formatOfMime(String mime) {
    if (mime == null) return "unknown";
    if (mime.equals("image/jpeg") || mime.equals("image/jpg")) return "jpeg";
    if (mime.equals("image/png") || mime.equals("image/apng")) return "png";
    if (mime.equals("image/gif")) return "gif";
    if (mime.equals("image/webp")) return "webp";
    if (mime.equals("image/avif")) return "avif";
    if (mime.equals("image/heic") || mime.equals("image/heif")) return "heic";
    if (mime.equals("image/bmp")) return "bmp";
    if (mime.equals("image/svg+xml")) return "svg";
    return "unknown";
  }
}
