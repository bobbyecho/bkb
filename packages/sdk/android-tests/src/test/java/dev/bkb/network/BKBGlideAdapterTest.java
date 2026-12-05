package dev.bkb.network;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import com.bumptech.glide.request.RequestListener;
import org.json.JSONObject;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;

public class BKBGlideAdapterTest {
  private static final String URL = "https://cdn.example.com/p/123.webp";

  private final FakeClock clock = new FakeClock(50000);
  private final RecordingSink sink = new RecordingSink();
  private final BKBGlideAdapter adapter = new BKBGlideAdapter(clock);

  @Before
  @After
  public void forgetVersions() {
    BKBLibraryVersions.clear();
  }

  private RequestListener<Object> install() {
    FakeGlide.Builder builder = new FakeGlide.Builder();
    adapter.install(builder, sink);
    return builder.listeners.get(0);
  }

  private static FakeGlide.BitmapDrawable drawable(int width, int height) {
    return new FakeGlide.BitmapDrawable(new FakeGlide.Bitmap(width, height));
  }

  @Test
  public void aBuilderThatCanTakeAGlobalListenerIsHooked() {
    FakeGlide.Builder builder = new FakeGlide.Builder();
    BKBLibraryVersions.register("glide", "5.0.5");

    BKBAdapterStatus status = adapter.install(builder, sink);

    assertEquals(BKBAdapterStatus.HOOKED, status.state);
    assertEquals("5.0.5", status.version);
    assertNull(status.reason);
    assertEquals(1, builder.listeners.size());
  }

  @Test
  public void installingTwiceOnOneBuilderAddsOneListener() {
    FakeGlide.Builder builder = new FakeGlide.Builder();

    adapter.install(builder, sink);
    adapter.install(builder, sink);

    assertEquals(1, builder.listeners.size());
  }

  @Test
  public void glideBefore49IsNotHookedWithTheReason() {
    BKBAdapterStatus status = adapter.install(new FakeGlide.Builder48(), sink);

    assertEquals(BKBAdapterStatus.NOT_HOOKED, status.state);
    assertEquals("Glide < 4.9", status.reason);
  }

  @Test
  public void aRemoteLoadIsReportedWithDecodedAndTargetSize() throws Exception {
    RequestListener<Object> listener = install();

    boolean consumed = listener.onResourceReady(drawable(400, 300), URL,
        new FakeGlide.FixedTarget(400, 300), FakeGlide.DataSource.REMOTE, true);

    assertFalse("a global listener must not consume the event", consumed);
    JSONObject item = sink.all().get(0);
    assertEquals(URL, item.getString("url"));
    assertEquals(50000L, item.getLong("endedAt"));
    assertEquals(50000L - BKBGlideAdapter.LOOKBACK_MS, item.getLong("startedAt"));
    assertEquals("glide", item.getJSONObject("library").getString("id"));
    assertEquals(400, item.getJSONObject("target").getInt("width"));
    assertEquals(300, item.getJSONObject("target").getInt("height"));
    assertEquals(480000L, item.getJSONObject("decoded").getLong("bytes"));
    assertEquals(400, item.getJSONObject("decoded").getInt("width"));
  }

  @Test
  public void loadsFromCachesAndLocalDataAreNotReported() {
    RequestListener<Object> listener = install();
    FakeGlide.DataSource[] skipped = {
      FakeGlide.DataSource.LOCAL, FakeGlide.DataSource.DATA_DISK_CACHE,
      FakeGlide.DataSource.RESOURCE_DISK_CACHE, FakeGlide.DataSource.MEMORY_CACHE
    };
    for (FakeGlide.DataSource source : skipped) {
      listener.onResourceReady(drawable(10, 10), URL, new FakeGlide.FixedTarget(10, 10), source, true);
    }
    listener.onResourceReady(drawable(10, 10), URL, null, null, true);
    listener.onResourceReady(drawable(10, 10), URL, null, "REMOTE", true);

    assertEquals(0, sink.all().size());
  }

  @Test
  public void aTargetThatDoesNotAnswerAtOnceLeavesTheTargetSizeOut() throws Exception {
    install().onResourceReady(drawable(8, 8), URL, new FakeGlide.FixedTarget(-1, -1),
        FakeGlide.DataSource.REMOTE, true);

    assertFalse(sink.all().get(0).has("target"));
  }

  @Test
  public void glideOriginalSizeCountsAsUnknown() throws Exception {
    install().onResourceReady(drawable(8, 8), URL,
        new FakeGlide.FixedTarget(com.bumptech.glide.request.target.Target.SIZE_ORIGINAL,
            com.bumptech.glide.request.target.Target.SIZE_ORIGINAL),
        FakeGlide.DataSource.REMOTE, true);

    assertFalse(sink.all().get(0).has("target"));
  }

  @Test
  public void aResourceWithoutABitmapLeavesTheDecodedSizeOut() throws Exception {
    install().onResourceReady(new Object(), URL, null, FakeGlide.DataSource.REMOTE, true);

    JSONObject item = sink.all().get(0);
    assertFalse(item.has("decoded"));
    assertFalse(item.has("target"));
  }

  @Test
  public void aGlideUrlModelReportsItsUrlNotItsCacheKey() throws Exception {
    install().onResourceReady(drawable(8, 8), new FakeGlide.Url(URL), null,
        FakeGlide.DataSource.REMOTE, true);

    assertEquals(URL, sink.all().get(0).getString("url"));
  }

  @Test
  public void aFailureIsReportedWithItsMessage() throws Exception {
    boolean consumed = install().onLoadFailed(new Exception("Failed to load resource"), URL, null, true);

    assertFalse(consumed);
    assertEquals("Failed to load resource", sink.all().get(0).getString("error"));
  }

  @Test
  public void aFailureWithoutAnExceptionStillSaysItFailed() throws Exception {
    install().onLoadFailed(null, URL, null, true);

    assertEquals("Load failed", sink.all().get(0).getString("error"));
  }

  @Test
  public void modelsThatAreNotNetworkUrlsAreIgnored() {
    RequestListener<Object> listener = install();

    listener.onLoadFailed(null, null, null, true);
    listener.onLoadFailed(null, "content://media/1", null, true);
    listener.onLoadFailed(null, 12345, null, true);
    listener.onResourceReady(drawable(8, 8), new Object(), null, FakeGlide.DataSource.REMOTE, true);

    assertEquals(0, sink.all().size());
  }

  @Test
  public void badArgumentsNeverReachGlide() {
    RequestListener<Object> listener = install();

    listener.onLoadFailed(null, null, null, false);
    listener.onResourceReady(null, null, null, null, false);

    assertEquals(0, sink.all().size());
  }

  @Test
  public void theRateCapAppliesAndIsCounted() {
    RequestListener<Object> listener = install();
    for (int index = 0; index < BKBLoadReporter.MAX_PER_SECOND + 10; index++) {
      listener.onLoadFailed(null, URL, null, true);
    }

    assertEquals(BKBLoadReporter.MAX_PER_SECOND, sink.all().size());
    assertEquals(10, adapter.droppedLoads());
  }

  @Test
  public void aThrowingGlideBuilderIsDegraded() {
    FakeGlide.Builder throwing = new FakeGlide.Builder() {
      @Override
      public FakeGlide.Builder addGlobalRequestListener(RequestListener<Object> listener) {
        throw new IllegalStateException("builder bug");
      }
    };

    BKBAdapterStatus status = adapter.install(throwing, sink);

    assertEquals(BKBAdapterStatus.DEGRADED, status.state);
    assertTrue(status.reason.contains("builder bug"));
  }
}
