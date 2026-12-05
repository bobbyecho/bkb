package dev.bkb.network;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import coil.EventListener;
import org.json.JSONObject;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;

public class BKBCoilAdapterTest {
  private static final String URL = "https://cdn.example.com/p/9.jpg";

  private final FakeClock clock = new FakeClock(70000);
  private final RecordingSink sink = new RecordingSink();
  private final BKBCoilAdapter adapter = new BKBCoilAdapter(clock);

  @Before
  @After
  public void forgetVersions() {
    BKBLibraryVersions.clear();
  }

  private EventListener install() {
    FakeCoil.Builder builder = new FakeCoil.Builder();
    adapter.install(builder, sink);
    return builder.listener;
  }

  private static FakeGlide.BitmapDrawable drawable(int width, int height) {
    return new FakeGlide.BitmapDrawable(new FakeGlide.Bitmap(width, height));
  }

  private FakeCoil.Request start(EventListener listener, Object data) {
    FakeCoil.Request request = new FakeCoil.Request(data);
    listener.onStart(request);
    return request;
  }

  @Test
  public void coil2IsHookedThroughItsEventListener() {
    FakeCoil.Builder builder = new FakeCoil.Builder();
    BKBLibraryVersions.register("coil", "2.0.0");

    BKBAdapterStatus status = adapter.install(builder, sink);

    assertEquals(BKBAdapterStatus.HOOKED, status.state);
    assertEquals("2.0.0", status.version);
    assertNull(status.reason);
    assertEquals(1, builder.calls);
  }

  @Test
  public void installingTwiceOnOneBuilderSetsOneListener() {
    FakeCoil.Builder builder = new FakeCoil.Builder();

    adapter.install(builder, sink);
    adapter.install(builder, sink);

    assertEquals(1, builder.calls);
  }

  @Test
  public void coil3StaysAtOkHttpLevelAndTouchesNothing() {
    coil3.ImageLoader.Builder builder = new coil3.ImageLoader.Builder();

    BKBAdapterStatus status = adapter.install(builder, sink);

    assertEquals(BKBAdapterStatus.DEGRADED, status.state);
    assertEquals("Coil 3: OkHttp level only", status.reason);
    assertEquals(0, builder.eventListenerCalls);
  }

  @Test
  public void aBuilderWithoutAnEventListenerMethodIsNotHooked() {
    BKBAdapterStatus status = adapter.install(new Object(), sink);

    assertEquals(BKBAdapterStatus.NOT_HOOKED, status.state);
  }

  @Test
  public void aNetworkLoadIsReportedWithResolvedSizeAndDecodedBitmap() throws Exception {
    EventListener listener = install();
    FakeCoil.Request request = start(listener, URL);
    listener.resolveSizeEnd(request,
        new FakeCoil.Size(new FakeCoil.Pixels(540), new FakeCoil.Pixels(360)));
    clock.now += 120;

    listener.onSuccess(request, new FakeCoil.Success(FakeCoil.DataSource.NETWORK, drawable(540, 360)));

    JSONObject item = sink.all().get(0);
    assertEquals(URL, item.getString("url"));
    assertEquals(70000L, item.getLong("startedAt"));
    assertEquals(70120L, item.getLong("endedAt"));
    assertEquals("coil", item.getJSONObject("library").getString("id"));
    assertEquals(540, item.getJSONObject("target").getInt("width"));
    assertEquals(360, item.getJSONObject("target").getInt("height"));
    assertEquals(540 * 360 * 4L, item.getJSONObject("decoded").getLong("bytes"));
  }

  @Test
  public void anUndefinedDimensionLeavesTheTargetSizeOut() throws Exception {
    EventListener listener = install();
    FakeCoil.Request request = start(listener, URL);
    listener.resolveSizeEnd(request,
        new FakeCoil.Size(new FakeCoil.Undefined(), new FakeCoil.Pixels(100)));

    listener.onSuccess(request, new FakeCoil.Success(FakeCoil.DataSource.NETWORK, null));

    JSONObject item = sink.all().get(0);
    assertFalse(item.has("target"));
    assertFalse(item.has("decoded"));
  }

  @Test
  public void loadsFromCachesAreNotReported() {
    EventListener listener = install();
    FakeCoil.DataSource[] cached = {
      FakeCoil.DataSource.MEMORY_CACHE, FakeCoil.DataSource.MEMORY, FakeCoil.DataSource.DISK
    };
    for (FakeCoil.DataSource source : cached) {
      FakeCoil.Request request = start(listener, URL);
      listener.onSuccess(request, new FakeCoil.Success(source, drawable(10, 10)));
    }

    assertEquals(0, sink.all().size());
  }

  @Test
  public void requestsAreToldApartByInstanceEvenWhenTheyAreEqual() {
    EventListener listener = install();
    FakeCoil.Request first = start(listener, URL);
    FakeCoil.Request second = start(listener, URL);

    listener.onSuccess(second, new FakeCoil.Success(FakeCoil.DataSource.NETWORK, null));
    listener.onSuccess(first, new FakeCoil.Success(FakeCoil.DataSource.NETWORK, null));

    assertEquals(2, sink.all().size());
  }

  @Test
  public void aFailureIsReportedWithItsThrowable() throws Exception {
    EventListener listener = install();
    FakeCoil.Request request = start(listener, URL);

    listener.onError(request, new FakeCoil.Failure(new java.io.IOException("HTTP 500")));

    assertTrue(sink.all().get(0).getString("error").contains("HTTP 500"));
  }

  @Test
  public void aCancelledRequestIsForgottenAndNeverReported() {
    EventListener listener = install();
    FakeCoil.Request request = start(listener, URL);

    listener.onCancel(request);
    listener.onSuccess(request, new FakeCoil.Success(FakeCoil.DataSource.NETWORK, null));

    assertEquals(0, sink.all().size());
  }

  @Test
  public void dataThatIsNotANetworkUrlIsNotReported() {
    EventListener listener = install();

    FakeCoil.Request local = start(listener, "file:///sdcard/a.jpg");
    listener.onSuccess(local, new FakeCoil.Success(FakeCoil.DataSource.NETWORK, null));
    FakeCoil.Request resource = start(listener, 12345);
    listener.onSuccess(resource, new FakeCoil.Success(FakeCoil.DataSource.NETWORK, null));

    assertEquals(0, sink.all().size());
  }

  @Test
  public void badInputNeverReachesCoil() {
    EventListener listener = install();

    listener.onStart(null);
    listener.resolveSizeEnd(null, null);
    listener.resolveSizeStart(null);
    listener.fetchStart(null, null, null);
    listener.onSuccess(null, null);
    listener.onError(null, null);
    listener.onCancel(null);

    assertEquals(0, sink.all().size());
  }

  @Test
  public void startedRequestsThatNeverFinishStayBounded() {
    EventListener listener = install();
    FakeCoil.Request first = start(listener, URL);
    for (int index = 0; index < BKBInFlightLoads.CAPACITY * 4; index++) start(listener, URL);

    listener.onSuccess(first, new FakeCoil.Success(FakeCoil.DataSource.NETWORK, null));

    assertEquals("the oldest start was forgotten", 0, sink.all().size());
  }

  @Test
  public void theRateCapAppliesAndIsCounted() {
    EventListener listener = install();
    for (int index = 0; index < BKBLoadReporter.MAX_PER_SECOND + 7; index++) {
      listener.onError(start(listener, URL), new FakeCoil.Failure(null));
    }

    assertEquals(BKBLoadReporter.MAX_PER_SECOND, sink.all().size());
    assertEquals(7, adapter.droppedLoads());
  }
}
