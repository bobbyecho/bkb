package dev.bkb.network;

// WebP: a RIFF file whose first chunk is VP8 (lossy), VP8L (lossless) or VP8X (extended, with
// animation and alpha flags and the canvas size).
final class BKBWebpProbe {
  private static final int CHUNK = 12;
  private static final int DATA = 20;

  private BKBWebpProbe() { }

  static boolean matches(byte[] data, int size) {
    return BKBImageProbe.startsWith(data, size, 0, "RIFF")
        && BKBImageProbe.startsWith(data, size, 8, "WEBP");
  }

  static BKBImageProbe.Facts probe(byte[] data, int size) {
    if (BKBImageProbe.startsWith(data, size, CHUNK, "VP8X") && size >= DATA + 10) {
      return extended(data);
    }
    if (BKBImageProbe.startsWith(data, size, CHUNK, "VP8L") && size >= DATA + 5) {
      return lossless(data);
    }
    if (BKBImageProbe.startsWith(data, size, CHUNK, "VP8 ") && size >= DATA + 10) {
      return lossy(data);
    }
    return new BKBImageProbe.Facts("webp", null, null, null, null);
  }

  private static BKBImageProbe.Facts extended(byte[] data) {
    int flags = BKBImageProbe.u8(data, DATA);
    long width = 1 + (BKBImageProbe.le16(data, DATA + 4) | BKBImageProbe.u8(data, DATA + 6) << 16);
    long height = 1 + (BKBImageProbe.le16(data, DATA + 7) | BKBImageProbe.u8(data, DATA + 9) << 16);
    return new BKBImageProbe.Facts("webp", BKBImageProbe.dimension(width),
        BKBImageProbe.dimension(height), (flags & 0x02) != 0, (flags & 0x10) != 0);
  }

  private static BKBImageProbe.Facts lossless(byte[] data) {
    if (BKBImageProbe.u8(data, DATA) != 0x2f) return new BKBImageProbe.Facts("webp", null, null, null, null);
    long bits = BKBImageProbe.le32(data, DATA + 1);
    return new BKBImageProbe.Facts("webp", BKBImageProbe.dimension((bits & 0x3fff) + 1),
        BKBImageProbe.dimension(((bits >> 14) & 0x3fff) + 1), Boolean.FALSE, ((bits >> 28) & 1) != 0);
  }

  // The frame header after the 3-byte tag starts with the start code 9d 01 2a.
  private static BKBImageProbe.Facts lossy(byte[] data) {
    boolean startCode = BKBImageProbe.u8(data, DATA + 3) == 0x9d
        && BKBImageProbe.u8(data, DATA + 4) == 0x01 && BKBImageProbe.u8(data, DATA + 5) == 0x2a;
    if (!startCode) return new BKBImageProbe.Facts("webp", null, null, null, null);
    return new BKBImageProbe.Facts("webp",
        BKBImageProbe.dimension(BKBImageProbe.le16(data, DATA + 6) & 0x3fff),
        BKBImageProbe.dimension(BKBImageProbe.le16(data, DATA + 8) & 0x3fff),
        Boolean.FALSE, Boolean.FALSE);
  }
}
