package dev.bkb.network;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import okhttp3.MediaType;
import okhttp3.ResponseBody;
import okio.Buffer;
import okio.BufferedSource;
import okio.ForwardingSource;
import okio.Okio;
import okio.Source;

// Wraps a response body so BKB learns how many bytes the app received and, for images, sees the
// first bytes. The app reads the same bytes it would have read: the wrapper forwards every read
// and only copies. It settles exactly once, when the last byte arrives, when the app closes the
// body or when a read fails. Memory: at most `captureLimit` bytes per in-flight body.
final class BKBBodyTap {
  static final int IMAGE_CAPTURE_BYTES = 64 * 1024;

  enum Reason {
    COMPLETE,
    CLOSED_EARLY,
    FAILED
  }

  // `head` holds the first `headLength` bytes of the body (null when none were kept).
  static final class Settlement {
    final Reason reason;
    final long bytes;
    final byte[] head;
    final int headLength;
    final IOException error;

    Settlement(Reason reason, long bytes, byte[] head, int headLength, IOException error) {
      this.reason = reason;
      this.bytes = bytes;
      this.head = head;
      this.headLength = headLength;
      this.error = error;
    }
  }

  // A byte buffer that hands out its backing array, so settling does not copy it.
  private static final class Head extends ByteArrayOutputStream {
    Head(int capacity) {
      super(capacity);
    }

    byte[] array() {
      return buf;
    }
  }

  interface Listener {
    void onSettled(Settlement settlement);
  }

  private BKBBodyTap() { }

  static ResponseBody wrap(ResponseBody body, int captureLimit, Listener listener) {
    return new TappedBody(body, captureLimit, listener);
  }

  private static final class TappedBody extends ResponseBody {
    private final ResponseBody original;
    private final TapSource tap;
    private BufferedSource buffered;

    TappedBody(ResponseBody original, int captureLimit, Listener listener) {
      this.original = original;
      this.tap = new TapSource(original.source(), original.contentLength(), captureLimit, listener);
    }

    @Override
    public MediaType contentType() {
      return original.contentType();
    }

    @Override
    public long contentLength() {
      return original.contentLength();
    }

    @Override
    public synchronized BufferedSource source() {
      if (buffered == null) buffered = Okio.buffer(tap);
      return buffered;
    }
  }

  private static final class TapSource extends ForwardingSource {
    private final long declaredLength;
    private final int captureLimit;
    private final Listener listener;
    private final Object lock = new Object();
    private Head head;
    private long bytes;
    private boolean settled;

    TapSource(Source delegate, long declaredLength, int captureLimit, Listener listener) {
      super(delegate);
      this.declaredLength = declaredLength;
      this.captureLimit = captureLimit;
      this.listener = listener;
    }

    @Override
    public long read(Buffer sink, long byteCount) throws IOException {
      long offset = sink.size();
      long read;
      try {
        read = super.read(sink, byteCount);
      } catch (IOException failure) {
        settle(Reason.FAILED, failure);
        throw failure;
      }
      if (read == -1) {
        settle(Reason.COMPLETE, null);
      } else if (record(sink, offset, read)) {
        settle(Reason.COMPLETE, null);
      }
      return read;
    }

    @Override
    public void close() throws IOException {
      settle(Reason.CLOSED_EARLY, null);
      super.close();
    }

    // Counts the bytes and copies those inside the capture limit. Returns true when the declared
    // length is reached: some readers never ask for the end of the stream.
    private boolean record(Buffer sink, long offset, long read) {
      synchronized (lock) {
        if (settled) return false;
        bytes += read;
        copyHead(sink, offset, read);
        return declaredLength >= 0 && bytes >= declaredLength;
      }
    }

    private void copyHead(Buffer sink, long offset, long read) {
      if (captureLimit <= 0) return;
      if (head == null) {
        int initial = declaredLength > 0 ? (int) Math.min(declaredLength, captureLimit) : 8192;
        head = new Head(Math.min(initial, captureLimit));
      }
      long room = captureLimit - head.size();
      if (room <= 0) return;
      try {
        sink.copyTo(head, offset, Math.min(room, read));
      } catch (IOException ignored) {
        // The copy is best effort; the app still gets its bytes.
      }
    }

    private void settle(Reason requested, IOException error) {
      Settlement settlement;
      synchronized (lock) {
        if (settled) return;
        settled = true;
        boolean complete = requested == Reason.CLOSED_EARLY && declaredLength >= 0 && bytes >= declaredLength;
        Reason reason = complete ? Reason.COMPLETE : requested;
        settlement = new Settlement(reason, bytes, head == null ? null : head.array(),
            head == null ? 0 : head.size(), error);
      }
      listener.onSettled(settlement);
    }
  }
}
