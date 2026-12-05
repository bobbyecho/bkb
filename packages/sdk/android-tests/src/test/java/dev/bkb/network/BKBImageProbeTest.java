package dev.bkb.network;

import static dev.bkb.network.ImageBytes.*;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.util.Arrays;
import org.junit.Test;

public class BKBImageProbeTest {
  private static BKBImageProbe.Facts probe(byte[] data) {
    return BKBImageProbe.probe(data, data.length);
  }

  private static void assertFacts(BKBImageProbe.Facts facts, String format, Integer width,
      Integer height, Boolean animated, Boolean alpha) {
    assertNotNull(facts);
    assertEquals(format, facts.format);
    assertEquals(width, facts.width);
    assertEquals(height, facts.height);
    assertEquals(animated, facts.animated);
    assertEquals(alpha, facts.hasAlpha);
  }

  @Test
  public void pngWithAlphaChannel() {
    assertFacts(probe(png(640, 480, 6)), "png", 640, 480, false, true);
  }

  @Test
  public void pngRgbWithoutTransparencyHasNoAlpha() {
    assertFacts(probe(png(32, 16, 2)), "png", 32, 16, false, false);
  }

  @Test
  public void pngPaletteWithTransparencyChunkHasAlpha() {
    byte[] trns = pngChunk("tRNS", new byte[] {0});
    assertFacts(probe(png(10, 10, 3, trns)), "png", 10, 10, false, true);
  }

  @Test
  public void animatedPngIsDetectedFromAcTl() {
    byte[] actl = pngChunk("acTL", new byte[8]);
    assertFacts(probe(png(10, 10, 6, actl)), "png", 10, 10, true, true);
  }

  @Test
  public void pngCutBeforeTheImageDataKeepsAlphaUnknown() {
    byte[] data = png(20, 30, 3);
    BKBImageProbe.Facts facts = BKBImageProbe.probe(data, 33);
    assertFacts(facts, "png", 20, 30, null, null);
  }

  @Test
  public void jpegSizeComesFromTheFirstFrameMarkerAndSkipsTables() {
    assertFacts(probe(jpeg(0xc0, 300, 200)), "jpeg", 300, 200, false, false);
  }

  @Test
  public void progressiveJpegIsRecognised() {
    assertFacts(probe(jpeg(0xc2, 1200, 900)), "jpeg", 1200, 900, false, false);
  }

  @Test
  public void jpegWithoutAFrameMarkerKeepsTheSizeUnknown() {
    byte[] data = concat(bytes(0xff, 0xd8, 0xff, 0xe0), be16(4), bytes(0, 0));
    assertFacts(probe(data), "jpeg", null, null, false, false);
  }

  @Test
  public void gifWithLoopExtensionIsAnimated() {
    byte[] data = concat(gifHeader(240, 180), gifLoopExtension(), gifFrame(), bytes(0x3b));
    assertFacts(probe(data), "gif", 240, 180, true, false);
  }

  @Test
  public void gifWithTwoFramesIsAnimated() {
    byte[] data = concat(gifHeader(8, 8), gifFrame(), gifFrame(), bytes(0x3b));
    assertFacts(probe(data), "gif", 8, 8, true, false);
  }

  @Test
  public void staticTransparentGif() {
    byte[] data = concat(gifHeader(8, 4), gifTransparentControl(), gifFrame(), bytes(0x3b));
    assertFacts(probe(data), "gif", 8, 4, false, true);
  }

  @Test
  public void gifCutInTheFirstFrameKeepsAnimationUnknown() {
    byte[] data = concat(gifHeader(8, 4), bytes(0x2c, 0, 0));
    assertFacts(BKBImageProbe.probe(data, data.length), "gif", 8, 4, null, null);
  }

  @Test
  public void lossyWebp() {
    byte[] frame = concat(bytes(0, 0, 0, 0x9d, 0x01, 0x2a), le16(800), le16(600), new byte[4]);
    assertFacts(probe(webpRiff("VP8 ", frame)), "webp", 800, 600, false, false);
  }

  @Test
  public void losslessWebpReadsSizeAndAlphaBit() {
    long bits = (999) | (499L << 14) | (1L << 28);
    byte[] data = concat(bytes(0x2f), le32(bits));
    assertFacts(probe(webpRiff("VP8L", data)), "webp", 1000, 500, false, true);
  }

  @Test
  public void extendedWebpReadsAnimationAndAlphaFlags() {
    byte[] data = concat(bytes(0x12, 0, 0, 0), bytes(0xff, 0x01, 0), bytes(0x7f, 0x00, 0), new byte[4]);
    assertFacts(probe(webpRiff("VP8X", data)), "webp", 512, 128, true, true);
  }

  @Test
  public void avifSizeAndAlphaComeFromTheIsoBoxes() {
    assertFacts(probe(isoImage("avif", 4032, 3024, true)), "avif", 4032, 3024, false, true);
  }

  @Test
  public void avifWithoutAuxiliaryAlphaHasNoAlpha() {
    assertFacts(probe(isoImage("avif", 64, 48, false)), "avif", 64, 48, false, false);
  }

  @Test
  public void heicIsToldApartFromAvifByItsBrands() {
    assertFacts(probe(isoImage("heic", 3000, 2000, false)), "heic", 3000, 2000, false, false);
  }

  @Test
  public void bmpReadsSizeAndIgnoresRowOrder() {
    assertFacts(probe(bmp(40, 100, -50)), "bmp", 100, 50, false, null);
  }

  @Test
  public void unknownBytesGiveNoFacts() {
    assertNull(probe(ascii("<html><body>not an image</body></html>")));
    assertNull(probe(new byte[0]));
  }

  @Test
  public void everyPrefixOfEverySampleIsHandledWithoutAnException() {
    byte[][] samples = {png(5, 5, 6), jpeg(0xc0, 5, 5), concat(gifHeader(5, 5), gifFrame()),
        webpRiff("VP8X", new byte[10]), isoImage("avif", 5, 5, true), bmp(40, 5, 5)};
    for (byte[] sample : samples) {
      for (int length = 0; length <= sample.length; length++) {
        BKBImageProbe.probe(Arrays.copyOf(sample, sample.length), length);
      }
    }
    assertTrue(true);
  }
}
