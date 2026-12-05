package dev.bkb.network;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertSame;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

import java.io.IOException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import okhttp3.MediaType;
import okhttp3.ResponseBody;
import okio.Buffer;
import okio.BufferedSource;
import okio.Source;
import org.junit.Test;

public class BKBBodyTapTest {
  private static final class Recorder implements BKBBodyTap.Listener {
    final List<BKBBodyTap.Settlement> settlements = new ArrayList<BKBBodyTap.Settlement>();

    @Override
    public void onSettled(BKBBodyTap.Settlement settlement) {
      settlements.add(settlement);
    }
  }

  private static byte[] headOf(BKBBodyTap.Settlement settlement) {
    return Arrays.copyOf(settlement.head, settlement.headLength);
  }

  private static byte[] pattern(int length) {
    byte[] data = new byte[length];
    for (int i = 0; i < length; i++) data[i] = (byte) (i % 251);
    return data;
  }

  private static ResponseBody bodyOf(byte[] data, long declaredLength) {
    Buffer buffer = new Buffer().write(data);
    return ResponseBody.create(MediaType.parse("image/png"), declaredLength, buffer);
  }

  private static ResponseBody failingBody(final byte[] first, final long declared) {
    Source source = new Source() {
      private boolean sent;

      @Override
      public long read(Buffer sink, long byteCount) throws IOException {
        if (sent) throw new IOException("connection reset");
        sent = true;
        sink.write(first);
        return first.length;
      }

      @Override
      public okio.Timeout timeout() {
        return okio.Timeout.NONE;
      }

      @Override
      public void close() { }
    };
    return ResponseBody.create(MediaType.parse("image/png"), declared, okio.Okio.buffer(source));
  }

  @Test
  public void readingToTheEndSettlesOnceWithCountAndHead() throws Exception {
    byte[] data = pattern(1000);
    Recorder recorder = new Recorder();
    ResponseBody tapped = BKBBodyTap.wrap(bodyOf(data, -1), 64, recorder);
    assertArrayEquals(data, tapped.bytes());
    tapped.close();
    tapped.close();
    assertEquals(1, recorder.settlements.size());
    BKBBodyTap.Settlement settlement = recorder.settlements.get(0);
    assertEquals(BKBBodyTap.Reason.COMPLETE, settlement.reason);
    assertEquals(1000, settlement.bytes);
    assertArrayEquals(Arrays.copyOf(data, 64), headOf(settlement));
  }

  @Test
  public void contentTypeAndLengthAreKept() {
    ResponseBody tapped = BKBBodyTap.wrap(bodyOf(pattern(10), 10), 0, new Recorder());
    assertEquals("image/png", tapped.contentType().toString());
    assertEquals(10, tapped.contentLength());
  }

  @Test
  public void aCaptureLimitOfZeroKeepsNoBytes() throws Exception {
    Recorder recorder = new Recorder();
    ResponseBody tapped = BKBBodyTap.wrap(bodyOf(pattern(500), -1), 0, recorder);
    tapped.bytes();
    assertNull(recorder.settlements.get(0).head);
    assertEquals(500, recorder.settlements.get(0).bytes);
  }

  @Test
  public void closingEarlySettlesOnceAsClosedEarly() throws Exception {
    Recorder recorder = new Recorder();
    ResponseBody tapped = BKBBodyTap.wrap(bodyOf(pattern(100000), -1), 64, recorder);
    BufferedSource source = tapped.source();
    source.readByteArray(10);
    assertTrue(recorder.settlements.isEmpty());
    tapped.close();
    tapped.close();
    assertEquals(1, recorder.settlements.size());
    assertEquals(BKBBodyTap.Reason.CLOSED_EARLY, recorder.settlements.get(0).reason);
  }

  @Test
  public void closingWithoutReadingStillSettlesOnce() {
    Recorder recorder = new Recorder();
    BKBBodyTap.wrap(bodyOf(pattern(100), -1), 64, recorder).close();
    assertEquals(1, recorder.settlements.size());
    assertEquals(0, recorder.settlements.get(0).bytes);
  }

  @Test
  public void aReadErrorSettlesOnceAsFailedAndIsRethrown() throws Exception {
    Recorder recorder = new Recorder();
    ResponseBody tapped = BKBBodyTap.wrap(failingBody(pattern(30), -1), 64, recorder);
    try {
      tapped.bytes();
      fail("the read error must reach the app");
    } catch (IOException expected) {
      assertEquals("connection reset", expected.getMessage());
    }
    tapped.close();
    assertEquals(1, recorder.settlements.size());
    assertEquals(BKBBodyTap.Reason.FAILED, recorder.settlements.get(0).reason);
    assertEquals(30, recorder.settlements.get(0).bytes);
    assertEquals("connection reset", recorder.settlements.get(0).error.getMessage());
  }

  @Test
  public void aSlowReaderOneByteAtATimeStillSettlesOnce() throws Exception {
    byte[] data = pattern(300);
    Recorder recorder = new Recorder();
    ResponseBody tapped = BKBBodyTap.wrap(bodyOf(data, -1), 100, recorder);
    BufferedSource source = tapped.source();
    byte[] read = new byte[data.length];
    for (int i = 0; i < data.length; i++) read[i] = source.readByte();
    assertTrue(recorder.settlements.isEmpty() || recorder.settlements.size() == 1);
    assertTrue(source.exhausted());
    tapped.close();
    assertEquals(1, recorder.settlements.size());
    assertArrayEquals(data, read);
    assertArrayEquals(Arrays.copyOf(data, 100), headOf(recorder.settlements.get(0)));
  }

  @Test
  public void reachingTheDeclaredLengthCountsAsCompleteEvenWithoutReadingTheEnd() throws Exception {
    byte[] data = pattern(2000);
    Recorder recorder = new Recorder();
    ResponseBody tapped = BKBBodyTap.wrap(bodyOf(data, 2000), 64, recorder);
    tapped.source().readByteArray(2000);
    tapped.close();
    assertEquals(1, recorder.settlements.size());
    assertEquals(BKBBodyTap.Reason.COMPLETE, recorder.settlements.get(0).reason);
    assertEquals(2000, recorder.settlements.get(0).bytes);
  }

  @Test
  public void theCapturedHeadNeverExceedsTheLimit() throws Exception {
    Recorder recorder = new Recorder();
    ResponseBody tapped = BKBBodyTap.wrap(bodyOf(pattern(200000), 200000), 65536, recorder);
    tapped.bytes();
    assertEquals(65536, recorder.settlements.get(0).headLength);
    assertEquals(200000, recorder.settlements.get(0).bytes);
  }

  @Test
  public void sourceReturnsTheSameBufferedSourceEachTime() {
    ResponseBody tapped = BKBBodyTap.wrap(bodyOf(pattern(10), -1), 0, new Recorder());
    assertSame(tapped.source(), tapped.source());
  }
}
