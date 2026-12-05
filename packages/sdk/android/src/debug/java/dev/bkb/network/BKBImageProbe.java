package dev.bkb.network;

// Reads image facts from the first bytes of a file. Pure Java (no Android classes), so it runs
// in JVM tests. Nothing is decoded: each format has a header that states the size. A field the
// header does not settle stays null, never zero.
final class BKBImageProbe {
  static final class Facts {
    final String format;
    final Integer width;
    final Integer height;
    final Boolean animated;
    final Boolean hasAlpha;

    Facts(String format, Integer width, Integer height, Boolean animated, Boolean hasAlpha) {
      this.format = format;
      this.width = width;
      this.height = height;
      this.animated = animated;
      this.hasAlpha = hasAlpha;
    }
  }

  private BKBImageProbe() { }

  // Returns null when the bytes are not a recognised image.
  static Facts probe(byte[] data, int length) {
    int size = Math.min(length, data.length);
    if (BKBPngProbe.matches(data, size)) return BKBPngProbe.probe(data, size);
    if (BKBJpegProbe.matches(data, size)) return BKBJpegProbe.probe(data, size);
    if (BKBGifProbe.matches(data, size)) return BKBGifProbe.probe(data, size);
    if (BKBWebpProbe.matches(data, size)) return BKBWebpProbe.probe(data, size);
    if (BKBIsoImageProbe.matches(data, size)) return BKBIsoImageProbe.probe(data, size);
    if (BKBBmpProbe.matches(data, size)) return BKBBmpProbe.probe(data, size);
    return null;
  }

  static int u8(byte[] data, int at) {
    return data[at] & 0xff;
  }

  static int be16(byte[] data, int at) {
    return u8(data, at) << 8 | u8(data, at + 1);
  }

  static long be32(byte[] data, int at) {
    return ((long) be16(data, at) << 16) | be16(data, at + 2);
  }

  static int le16(byte[] data, int at) {
    return u8(data, at) | u8(data, at + 1) << 8;
  }

  static long le32(byte[] data, int at) {
    return ((long) le16(data, at + 2) << 16) | le16(data, at);
  }

  static boolean startsWith(byte[] data, int size, int at, String text) {
    if (at < 0 || at + text.length() > size) return false;
    for (int i = 0; i < text.length(); i++) {
      if (data[at + i] != (byte) text.charAt(i)) return false;
    }
    return true;
  }

  // A dimension is only reported when it is positive and plausible.
  static Integer dimension(long value) {
    return value > 0 && value <= Integer.MAX_VALUE ? Integer.valueOf((int) value) : null;
  }
}
