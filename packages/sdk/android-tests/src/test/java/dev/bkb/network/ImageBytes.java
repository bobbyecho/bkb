package dev.bkb.network;

import java.io.ByteArrayOutputStream;
import java.nio.charset.Charset;

// Minimal hand-built image headers for the probe tests. They are not decodable images: they
// hold exactly the bytes the probe reads.
final class ImageBytes {
  private static final Charset ASCII = Charset.forName("US-ASCII");

  private ImageBytes() { }

  static byte[] concat(byte[]... parts) {
    ByteArrayOutputStream out = new ByteArrayOutputStream();
    for (byte[] part : parts) out.write(part, 0, part.length);
    return out.toByteArray();
  }

  static byte[] ascii(String text) {
    return text.getBytes(ASCII);
  }

  static byte[] bytes(int... values) {
    byte[] result = new byte[values.length];
    for (int i = 0; i < values.length; i++) result[i] = (byte) values[i];
    return result;
  }

  static byte[] be16(int value) {
    return bytes(value >> 8, value);
  }

  static byte[] be32(long value) {
    return bytes((int) (value >> 24), (int) (value >> 16), (int) (value >> 8), (int) value);
  }

  static byte[] le16(int value) {
    return bytes(value, value >> 8);
  }

  static byte[] le32(long value) {
    return bytes((int) value, (int) (value >> 8), (int) (value >> 16), (int) (value >> 24));
  }

  static byte[] pngChunk(String type, byte[] data) {
    return concat(be32(data.length), ascii(type), data, be32(0));
  }

  static byte[] png(int width, int height, int colorType, byte[]... chunksBeforeData) {
    byte[] header = concat(be32(width), be32(height), bytes(8, colorType, 0, 0, 0));
    return concat(bytes(0x89, 'P', 'N', 'G', 0x0d, 0x0a, 0x1a, 0x0a), pngChunk("IHDR", header),
        concat(chunksBeforeData), pngChunk("IDAT", new byte[4]));
  }

  static byte[] jpeg(int sofMarker, int width, int height) {
    byte[] app0 = concat(bytes(0xff, 0xe0), be16(16), new byte[14]);
    byte[] dht = concat(bytes(0xff, 0xc4), be16(6), new byte[4]);
    byte[] sof = concat(bytes(0xff, sofMarker), be16(11), bytes(8), be16(height), be16(width),
        bytes(3, 1, 0x22, 0));
    return concat(bytes(0xff, 0xd8), app0, dht, sof, bytes(0xff, 0xda, 0, 2));
  }

  static byte[] gifHeader(int width, int height) {
    return concat(ascii("GIF89a"), le16(width), le16(height), bytes(0x80, 0, 0), new byte[6]);
  }

  static byte[] gifFrame() {
    return concat(bytes(0x2c), new byte[8], bytes(0), bytes(2, 1, 0x44, 0));
  }

  static byte[] gifTransparentControl() {
    return bytes(0x21, 0xf9, 4, 1, 0, 0, 0, 0);
  }

  static byte[] gifLoopExtension() {
    return concat(bytes(0x21, 0xff, 11), ascii("NETSCAPE2.0"), bytes(3, 1, 0, 0, 0));
  }

  static byte[] webpRiff(String chunk, byte[] data) {
    return concat(ascii("RIFF"), le32(4 + 8 + data.length), ascii("WEBP"), ascii(chunk),
        le32(data.length), data);
  }

  static byte[] isoBox(String type, byte[]... payload) {
    byte[] body = concat(payload);
    return concat(be32(8 + body.length), ascii(type), body);
  }

  static byte[] ftyp(String major, String... compatible) {
    byte[] brands = new byte[0];
    for (String brand : compatible) brands = concat(brands, ascii(brand));
    return isoBox("ftyp", ascii(major), be32(0), brands);
  }

  static byte[] isoImage(String major, int width, int height, boolean alpha) {
    byte[] ispe = isoBox("ispe", be32(0), be32(width), be32(height));
    byte[] alphaProperty = alpha
        ? isoBox("auxC", be32(0), ascii("urn:mpeg:mpegB:cicp:systems:auxiliary:alpha\0")) : new byte[0];
    byte[] ipco = isoBox("ipco", ispe, alphaProperty);
    return concat(ftyp(major, major, "mif1"), isoBox("meta", be32(0), isoBox("iprp", ipco)));
  }

  static byte[] bmp(long headerSize, int width, int height) {
    byte[] file = concat(ascii("BM"), le32(0), le32(0), le32(54));
    return concat(file, le32(headerSize), le32(width), le32(height), le16(1), le16(24), new byte[24]);
  }
}
