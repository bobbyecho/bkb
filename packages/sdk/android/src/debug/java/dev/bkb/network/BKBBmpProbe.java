package dev.bkb.network;

// BMP: the DIB header holds the size. Whether a 32-bit BMP uses its fourth byte as alpha
// depends on masks this probe does not read, so alpha stays unknown.
final class BKBBmpProbe {
  private BKBBmpProbe() { }

  static boolean matches(byte[] data, int size) {
    return size >= 26 && BKBImageProbe.startsWith(data, size, 0, "BM");
  }

  static BKBImageProbe.Facts probe(byte[] data, int size) {
    long header = BKBImageProbe.le32(data, 14);
    if (header == 12) {
      return facts(BKBImageProbe.le16(data, 18), BKBImageProbe.le16(data, 20));
    }
    if (header < 40 || size < 26) return new BKBImageProbe.Facts("bmp", null, null, Boolean.FALSE, null);
    long height = (int) BKBImageProbe.le32(data, 22);
    return facts(BKBImageProbe.le32(data, 18), Math.abs(height));
  }

  private static BKBImageProbe.Facts facts(long width, long height) {
    return new BKBImageProbe.Facts("bmp", BKBImageProbe.dimension(width),
        BKBImageProbe.dimension(height), Boolean.FALSE, null);
  }
}
