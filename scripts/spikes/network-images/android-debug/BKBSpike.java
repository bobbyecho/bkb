package dev.bkb.network;

import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import okhttp3.MediaType;
import okhttp3.ResponseBody;
import okio.Buffer;
import okio.Okio;
import okio.Source;

// THROWAWAY SPIKE (BKB-228, S3). Switch and micro-benchmark for the body tap, reached from the
// spike scene through two methods patched into the fixture's copy of BKBNetworkModule.
final class BKBSpike {
  static volatile boolean tapEnabled = true;
  static volatile boolean logBatches = true;

  private BKBSpike() { }

  static void configure(boolean tap, boolean log) {
    tapEnabled = tap;
    logBatches = log;
  }

  private static final class Quiet implements BKBBodyTap.Listener {
    @Override
    public void onSettled(BKBBodyTap.Settlement settlement) { }
  }

  private static ResponseBody body(byte[] data) {
    return ResponseBody.create(MediaType.parse("image/jpeg"), data.length, new Buffer().write(data));
  }

  private static long perRequestNanos(byte[] data, boolean tapped, int rounds) throws IOException {
    long start = System.nanoTime();
    for (int i = 0; i < rounds; i++) {
      ResponseBody body = tapped ? BKBBodyTap.wrap(body(data), BKBBodyTap.IMAGE_CAPTURE_BYTES, new Quiet()) : body(data);
      body.source().readByteArray();
      body.close();
    }
    return (System.nanoTime() - start) / rounds;
  }

  // A source that never ends and keeps nothing, so a held body costs only its readers.
  private static final class Endless implements Source {
    @Override
    public long read(Buffer sink, long byteCount) {
      long count = Math.min(byteCount, 8192);
      sink.write(new byte[(int) count]);
      return count;
    }

    @Override
    public okio.Timeout timeout() {
      return okio.Timeout.NONE;
    }

    @Override
    public void close() { }
  }

  // Bytes the runtime allocated (cumulative, so GC timing does not matter) per body, for bodies
  // that were each read for 70 000 bytes and are still open: what one in-flight image costs.
  private static long allocatedPerInFlight(boolean tapped, int count) throws IOException {
    List<ResponseBody> open = new ArrayList<ResponseBody>();
    long before = Long.parseLong(android.os.Debug.getRuntimeStat("art.gc.bytes-allocated"));
    for (int i = 0; i < count; i++) {
      ResponseBody body = ResponseBody.create(MediaType.parse("image/jpeg"), 400000, Okio.buffer(new Endless()));
      if (tapped) body = BKBBodyTap.wrap(body, BKBBodyTap.IMAGE_CAPTURE_BYTES, new Quiet());
      body.source().readByteArray(70000);
      open.add(body);
    }
    long after = Long.parseLong(android.os.Debug.getRuntimeStat("art.gc.bytes-allocated"));
    for (ResponseBody body : open) body.close();
    return (after - before) / count;
  }

  static String bench() {
    try {
      byte[] data = new byte[200 * 1024];
      perRequestNanos(data, true, 500);
      perRequestNanos(data, false, 500);
      long tapped = perRequestNanos(data, true, 3000);
      long plain = perRequestNanos(data, false, 3000);
      allocatedPerInFlight(true, 100);
      long plainA = allocatedPerInFlight(false, 300);
      long tappedA = allocatedPerInFlight(true, 300);
      return "tapUs=" + tapped / 1000.0 + " plainUs=" + plain / 1000.0
          + " allocatedPerInFlightB tapped=" + tappedA + " plain=" + plainA;
    } catch (IOException error) {
      return "bench failed " + error;
    }
  }
}
