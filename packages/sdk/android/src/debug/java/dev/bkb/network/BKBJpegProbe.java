package dev.bkb.network;

// JPEG: walk the marker segments to the first start-of-frame marker, which holds the size.
// JPEG has no alpha channel and no animation.
final class BKBJpegProbe {
  private BKBJpegProbe() { }

  static boolean matches(byte[] data, int size) {
    return size >= 3 && BKBImageProbe.u8(data, 0) == 0xff && BKBImageProbe.u8(data, 1) == 0xd8
        && BKBImageProbe.u8(data, 2) == 0xff;
  }

  static BKBImageProbe.Facts probe(byte[] data, int size) {
    int at = 2;
    while (at + 4 <= size) {
      if (BKBImageProbe.u8(data, at) != 0xff) return facts(null, null);
      int marker = BKBImageProbe.u8(data, at + 1);
      if (marker == 0xff) {
        at++;
        continue;
      }
      if (marker == 0xd8 || marker == 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        at += 2;
        continue;
      }
      int segment = BKBImageProbe.be16(data, at + 2);
      if (isStartOfFrame(marker)) return frame(data, size, at);
      if (marker == 0xda || segment < 2) break;
      at += 2 + segment;
    }
    return facts(null, null);
  }

  private static BKBImageProbe.Facts frame(byte[] data, int size, int at) {
    if (at + 9 > size) return facts(null, null);
    Integer height = BKBImageProbe.dimension(BKBImageProbe.be16(data, at + 5));
    Integer width = BKBImageProbe.dimension(BKBImageProbe.be16(data, at + 7));
    return facts(width, height);
  }

  // SOF0 to SOF15 except DHT (c4), JPG (c8) and DAC (cc).
  private static boolean isStartOfFrame(int marker) {
    return marker >= 0xc0 && marker <= 0xcf && marker != 0xc4 && marker != 0xc8 && marker != 0xcc;
  }

  private static BKBImageProbe.Facts facts(Integer width, Integer height) {
    return new BKBImageProbe.Facts("jpeg", width, height, Boolean.FALSE, Boolean.FALSE);
  }
}
