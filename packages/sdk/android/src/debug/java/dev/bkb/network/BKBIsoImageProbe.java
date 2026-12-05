package dev.bkb.network;

// AVIF and HEIC share the ISO base media file format. The ftyp brands name the format; the
// first `ispe` property in meta/iprp/ipco gives the size (for a tiled grid image the first
// property can be a tile, which this probe does not resolve). An alpha auxiliary image is named
// by its URN.
final class BKBIsoImageProbe {
  private static final String[] HEIC_BRANDS = {"heic", "heix", "heim", "heis", "hevc", "hevx", "mif1", "msf1"};

  private BKBIsoImageProbe() { }

  static boolean matches(byte[] data, int size) {
    return size >= 16 && BKBImageProbe.startsWith(data, size, 4, "ftyp") && format(data, size) != null;
  }

  static BKBImageProbe.Facts probe(byte[] data, int size) {
    String format = format(data, size);
    int ispe = find(data, size, "ispe");
    Integer width = null;
    Integer height = null;
    if (ispe >= 0 && ispe + 16 <= size) {
      width = BKBImageProbe.dimension(BKBImageProbe.be32(data, ispe + 8));
      height = BKBImageProbe.dimension(BKBImageProbe.be32(data, ispe + 12));
    }
    boolean sequence = containsBrand(data, size, "avis") || containsBrand(data, size, "msf1");
    boolean alpha = find(data, size, "auxiliary:alpha") >= 0 || find(data, size, "auxid:1") >= 0;
    boolean propertiesSeen = find(data, size, "ipco") >= 0 && find(data, size, "ispe") >= 0;
    return new BKBImageProbe.Facts(format, width, height, sequence,
        alpha ? Boolean.TRUE : (propertiesSeen ? Boolean.FALSE : null));
  }

  private static String format(byte[] data, int size) {
    if (containsBrand(data, size, "avif") || containsBrand(data, size, "avis")) return "avif";
    for (String brand : HEIC_BRANDS) {
      if (containsBrand(data, size, brand)) return "heic";
    }
    return null;
  }

  // The major brand sits at 8 and the compatible brands follow the minor version at 16.
  private static boolean containsBrand(byte[] data, int size, String brand) {
    long boxSize = BKBImageProbe.be32(data, 0);
    int end = (int) Math.min(size, boxSize < 16 ? 16 : boxSize);
    if (BKBImageProbe.startsWith(data, size, 8, brand)) return true;
    for (int at = 16; at + 4 <= end; at += 4) {
      if (BKBImageProbe.startsWith(data, size, at, brand)) return true;
    }
    return false;
  }

  // Offset of the first occurrence of `text`, which for a four-letter box type is its tag.
  private static int find(byte[] data, int size, String text) {
    for (int at = 0; at + text.length() <= size; at++) {
      if (BKBImageProbe.startsWith(data, size, at, text)) return at;
    }
    return -1;
  }
}
