package dev.bkb.network;

// What a decoded image object says about itself, read through public getters by name. Used for
// Glide's resource and Coil's result drawable; Fresco exposes no decoded size to a listener.
final class BKBBitmapFacts {
  private BKBBitmapFacts() { }

  // {width, height, allocationBytes} of a Bitmap or a BitmapDrawable, or null when the object is
  // anything else or any value is unknown (a Drawable without a bitmap has no byte count).
  static long[] decodedOf(Object resource) {
    if (resource == null) return null;
    Object bitmap = BKBReflect.has(resource, "getBitmap", 0)
        ? BKBReflect.call(resource, "getBitmap") : resource;
    if (bitmap == null) return null;
    int width = BKBReflect.positiveInt(BKBReflect.call(bitmap, "getWidth"));
    int height = BKBReflect.positiveInt(BKBReflect.call(bitmap, "getHeight"));
    int bytes = BKBReflect.positiveInt(BKBReflect.call(bitmap, "getAllocationByteCount"));
    if (bytes == 0) bytes = BKBReflect.positiveInt(BKBReflect.call(bitmap, "getByteCount"));
    if (width == 0 || height == 0 || bytes == 0) return null;
    return new long[] {width, height, bytes};
  }
}
