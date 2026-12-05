package dev.bkb.network;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import com.facebook.imagepipeline.listener.RequestListener2;
import java.util.HashSet;
import java.util.Set;
import org.json.JSONObject;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;

public class BKBFrescoAdapterTest {
  private static final String URL = "https://cdn.example.com/p/123.jpg";

  private final FakeClock clock = new FakeClock(10000);
  private final RecordingSink sink = new RecordingSink();
  private final BKBFrescoAdapter adapter = new BKBFrescoAdapter(clock);

  @Before
  @After
  public void forgetVersions() {
    BKBLibraryVersions.clear();
  }

  private RequestListener2 install(FakeFresco.Builder25 builder) {
    adapter.install(builder, sink);
    return FakeFresco.lastListener(builder);
  }

  private static FakeFresco.Context context(String id, String uri) {
    return new FakeFresco.Context(id, uri, null);
  }

  private void load(RequestListener2 listener, FakeFresco.Context context, long durationMs) {
    listener.onRequestStart(context);
    clock.now += durationMs;
    listener.onRequestSuccess(context);
  }

  @Test
  public void aBuilderWithoutAGetterIsHookedAndSaysItsSetIsReplaced() {
    BKBAdapterStatus status = adapter.install(new FakeFresco.Builder25(), sink);

    assertEquals(BKBAdapterStatus.HOOKED, status.state);
    assertTrue(status.reason.contains("replaced"));
  }

  @Test
  public void aBuilderWithAGetterKeepsTheListenersTheAppAlreadyAdded() {
    FakeFresco.Builder37 builder = new FakeFresco.Builder37();
    RequestListener2 appListener = FakeFrescoListeners.noop();
    Set<RequestListener2> existing = new HashSet<RequestListener2>();
    existing.add(appListener);
    builder.setRequestListener2s(existing);

    BKBAdapterStatus status = adapter.install(builder, sink);

    assertEquals(BKBAdapterStatus.HOOKED, status.state);
    assertNull(status.reason);
    assertEquals(2, builder.listeners.size());
    assertTrue(builder.listeners.contains(appListener));
  }

  @Test
  public void installingTwiceOnOneBuilderAddsOneListener() {
    FakeFresco.Builder37 builder = new FakeFresco.Builder37();

    BKBAdapterStatus first = adapter.install(builder, sink);
    BKBAdapterStatus second = adapter.install(builder, sink);

    assertEquals(1, builder.setCalls);
    assertEquals(1, builder.listeners.size());
    assertEquals(first, second);
  }

  @Test
  public void aBuilderWithoutRequestListener2IsNotHooked() {
    BKBAdapterStatus status = adapter.install(new FakeFresco.Builder20(), sink);

    assertEquals(BKBAdapterStatus.NOT_HOOKED, status.state);
    assertTrue(status.reason.startsWith("Fresco < 2.5"));
  }

  @Test
  public void aStatusCarriesTheRegisteredVersion() {
    BKBLibraryVersions.register("fresco", "2.5.0");

    assertEquals("2.5.0", adapter.install(new FakeFresco.Builder37(), sink).version);
  }

  @Test
  public void aLoadIsReportedWithItsUrlTimesAndResizeOptions() throws Exception {
    RequestListener2 listener = install(new FakeFresco.Builder37());
    FakeFresco.Context context = new FakeFresco.Context("1", URL, new FakeFresco.ResizeOptions(400, 300));

    load(listener, context, 212);

    JSONObject item = sink.all().get(0);
    assertEquals("image-load", item.getString("kind"));
    assertEquals(URL, item.getString("url"));
    assertEquals(10000L, item.getLong("startedAt"));
    assertEquals(10212L, item.getLong("endedAt"));
    assertEquals("fresco", item.getJSONObject("library").getString("id"));
    assertEquals(400, item.getJSONObject("target").getInt("width"));
    assertFalse(item.has("decoded"));
    assertFalse(item.has("error"));
  }

  @Test
  public void withoutResizeOptionsThereIsNoTargetSize() {
    RequestListener2 listener = install(new FakeFresco.Builder37());

    load(listener, context("1", URL), 5);

    assertFalse(sink.all().get(0).has("target"));
  }

  @Test
  public void loadsServedFromACacheAreNotReported() {
    RequestListener2 listener = install(new FakeFresco.Builder37());
    String[] origins = {"memory_bitmap", "memory_encoded", "disk", "local"};
    for (int index = 0; index < origins.length; index++) {
      FakeFresco.Context cached = context("c" + index, URL);
      cached.extras.put("origin", origins[index]);
      load(listener, cached, 1);
    }

    assertEquals(0, sink.all().size());
  }

  @Test
  public void aNetworkOrUnknownOriginIsReported() {
    RequestListener2 listener = install(new FakeFresco.Builder37());
    FakeFresco.Context network = context("n", URL);
    network.extras.put("origin", "network");
    FakeFresco.Context unknown = context("u", URL);
    unknown.extras.put("origin", 7);

    load(listener, network, 1);
    load(listener, unknown, 1);
    load(listener, context("m", URL), 1);

    assertEquals(3, sink.all().size());
  }

  @Test
  public void aFailureIsReportedWithItsMessageEvenFromACacheOrigin() throws Exception {
    RequestListener2 listener = install(new FakeFresco.Builder37());
    FakeFresco.Context context = context("f", URL);
    context.extras.put("origin", "memory_bitmap");

    listener.onRequestStart(context);
    listener.onRequestFailure(context, new java.io.IOException("Unexpected response code 404"));

    assertTrue(sink.all().get(0).getString("error").contains("Unexpected response code 404"));
  }

  @Test
  public void aCancelledLoadIsForgottenAndNotReported() {
    RequestListener2 listener = install(new FakeFresco.Builder37());
    FakeFresco.Context context = context("x", URL);

    listener.onRequestStart(context);
    listener.onRequestCancellation(context);
    listener.onRequestSuccess(context);

    assertEquals(0, sink.all().size());
  }

  @Test
  public void aSuccessWithoutAStartIsIgnored() {
    RequestListener2 listener = install(new FakeFresco.Builder37());

    listener.onRequestSuccess(context("never-started", URL));

    assertEquals(0, sink.all().size());
  }

  @Test
  public void nonNetworkUrlsAreNotReported() {
    RequestListener2 listener = install(new FakeFresco.Builder37());

    load(listener, context("a", "res:///2131230000"), 1);
    load(listener, context("b", "file:///data/a.png"), 1);

    assertEquals(0, sink.all().size());
  }

  private static final class ThrowingContext implements FakeFresco.ProducerContext {
    @Override
    public String getId() {
      return "boom";
    }

    @Override
    public Object getImageRequest() {
      throw new IllegalStateException("library bug");
    }

    @Override
    public Object getExtra(String key) {
      throw new IllegalStateException("library bug");
    }
  }

  @Test
  public void badInputNeverReachesTheLibrary() {
    RequestListener2 listener = install(new FakeFresco.Builder37());

    listener.onRequestStart(null);
    listener.onRequestSuccess(null);
    listener.onRequestFailure(null, null);
    listener.onRequestCancellation(null);
    listener.onProducerStart(null, null);
    ThrowingContext throwing = new ThrowingContext();
    listener.onRequestStart(throwing);
    listener.onRequestSuccess(throwing);

    assertEquals(0, sink.all().size());
  }

  @Test
  public void theListenerAnswersTheObjectMethodsAndIgnoredCallbacksNeutrally() {
    RequestListener2 listener = install(new FakeFresco.Builder37());

    assertFalse(listener.requiresExtraMap(context("a", URL), "producer"));
    assertEquals(listener, listener);
    assertFalse(listener.equals(new Object()));
    assertEquals(System.identityHashCode(listener), listener.hashCode());
    assertTrue(listener.toString().length() > 0);
  }

  @Test
  public void loadsThatNeverFinishDoNotAccumulateAndTheNewestStillReport() {
    RequestListener2 listener = install(new FakeFresco.Builder37());
    for (int index = 0; index < BKBInFlightLoads.CAPACITY * 4; index++) {
      listener.onRequestStart(context("stuck-" + index, URL));
    }
    FakeFresco.Context newest = context("stuck-" + (BKBInFlightLoads.CAPACITY * 4 - 1), URL);

    listener.onRequestSuccess(newest);
    listener.onRequestSuccess(context("stuck-0", URL));

    assertEquals(1, sink.all().size());
  }

  @Test
  public void theRateCapAppliesAndTheDropCountReachesTheStatusReason() {
    RequestListener2 listener = install(new FakeFresco.Builder37());
    for (int index = 0; index < BKBLoadReporter.MAX_PER_SECOND + 50; index++) {
      load(listener, context("l" + index, URL), 0);
    }

    assertEquals(BKBLoadReporter.MAX_PER_SECOND, sink.all().size());
    assertEquals(50, adapter.droppedLoads());
  }
}
