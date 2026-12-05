package dev.bkb.network;

// GIF: the logical screen gives the size. The block list tells whether it animates (a loop
// extension or a second frame) and whether a frame is transparent.
final class BKBGifProbe {
  private BKBGifProbe() { }

  static boolean matches(byte[] data, int size) {
    return BKBImageProbe.startsWith(data, size, 0, "GIF87a")
        || BKBImageProbe.startsWith(data, size, 0, "GIF89a");
  }

  static BKBImageProbe.Facts probe(byte[] data, int size) {
    if (size < 13) return new BKBImageProbe.Facts("gif", null, null, null, null);
    Integer width = BKBImageProbe.dimension(BKBImageProbe.le16(data, 6));
    Integer height = BKBImageProbe.dimension(BKBImageProbe.le16(data, 8));
    int flags = BKBImageProbe.u8(data, 10);
    int at = 13 + ((flags & 0x80) != 0 ? 3 * (1 << ((flags & 7) + 1)) : 0);
    int frames = 0;
    boolean transparent = false;
    boolean loop = false;
    boolean finished = false;
    while (at < size) {
      int block = BKBImageProbe.u8(data, at);
      if (block == 0x3b) {
        finished = true;
        break;
      }
      if (block == 0x21 && at + 2 < size) {
        int label = BKBImageProbe.u8(data, at + 1);
        if (label == 0xf9 && at + 3 < size && (BKBImageProbe.u8(data, at + 3) & 1) != 0) {
          transparent = true;
        }
        if (label == 0xff && BKBImageProbe.startsWith(data, size, at + 3, "NETSCAPE2.0")) {
          loop = true;
        }
        at = skipSubBlocks(data, size, at + 2);
      } else if (block == 0x2c && at + 10 <= size) {
        frames++;
        int local = BKBImageProbe.u8(data, at + 9);
        int tableEnd = at + 10 + ((local & 0x80) != 0 ? 3 * (1 << ((local & 7) + 1)) : 0);
        at = skipSubBlocks(data, size, tableEnd + 1);
      } else {
        break;
      }
      if (at < 0) break;
    }
    Boolean animated = loop || frames > 1 ? Boolean.TRUE : (finished ? Boolean.FALSE : null);
    Boolean alpha = transparent ? Boolean.TRUE : (finished ? Boolean.FALSE : null);
    return new BKBImageProbe.Facts("gif", width, height, animated, alpha);
  }

  // Returns the offset after the sub-block chain that starts at `at`, or -1 when it runs past
  // the sample.
  private static int skipSubBlocks(byte[] data, int size, int at) {
    int cursor = at;
    while (cursor < size) {
      int length = BKBImageProbe.u8(data, cursor);
      cursor += 1 + length;
      if (length == 0) return cursor;
    }
    return -1;
  }
}
