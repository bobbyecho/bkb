package dev.bkb.network;

// PNG: the IHDR chunk gives the size and colour type; chunks before the first IDAT tell whether
// transparency exists (tRNS) and whether the file is an APNG (acTL).
final class BKBPngProbe {
  private static final int SIGNATURE_LENGTH = 8;
  private static final int IHDR_DATA = 16;

  private BKBPngProbe() { }

  static boolean matches(byte[] data, int size) {
    return size >= SIGNATURE_LENGTH
        && BKBImageProbe.u8(data, 0) == 0x89
        && BKBImageProbe.startsWith(data, size, 1, "PNG\r\n")
        && BKBImageProbe.u8(data, 6) == 0x1a
        && BKBImageProbe.u8(data, 7) == 0x0a;
  }

  static BKBImageProbe.Facts probe(byte[] data, int size) {
    if (size < IHDR_DATA + 10 || !BKBImageProbe.startsWith(data, size, 12, "IHDR")) {
      return new BKBImageProbe.Facts("png", null, null, null, null);
    }
    Integer width = BKBImageProbe.dimension(BKBImageProbe.be32(data, IHDR_DATA));
    Integer height = BKBImageProbe.dimension(BKBImageProbe.be32(data, IHDR_DATA + 4));
    int colorType = BKBImageProbe.u8(data, IHDR_DATA + 9);
    boolean animated = false;
    boolean transparencyChunk = false;
    boolean reachedImageData = false;
    int at = IHDR_DATA + 13 + 4;
    while (at + 8 <= size) {
      long chunkLength = BKBImageProbe.be32(data, at);
      if (BKBImageProbe.startsWith(data, size, at + 4, "acTL")) animated = true;
      if (BKBImageProbe.startsWith(data, size, at + 4, "tRNS")) transparencyChunk = true;
      if (BKBImageProbe.startsWith(data, size, at + 4, "IDAT")) {
        reachedImageData = true;
        break;
      }
      long next = at + 12L + chunkLength;
      if (next > size) break;
      at = (int) next;
    }
    Boolean alpha = alpha(colorType, transparencyChunk, reachedImageData);
    // acTL always precedes the image data, so a sample cut before it cannot rule APNG out.
    Boolean moving = animated ? Boolean.TRUE : (reachedImageData ? Boolean.FALSE : null);
    return new BKBImageProbe.Facts("png", width, height, moving, alpha);
  }

  // Colour types 4 and 6 carry an alpha channel; the others only through a tRNS chunk, which
  // PNG places before the image data. Unknown when the sample ends before either is seen.
  private static Boolean alpha(int colorType, boolean transparencyChunk, boolean reachedImageData) {
    if (colorType == 4 || colorType == 6 || transparencyChunk) return Boolean.TRUE;
    return reachedImageData ? Boolean.FALSE : null;
  }
}
