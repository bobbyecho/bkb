package dev.bkb.network;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertSame;
import static org.junit.Assert.assertTrue;

import com.squareup.picasso.Picasso;
import java.net.URI;
import org.json.JSONObject;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;

public class BKBPicassoAdapterTest {
  private static final URI URL = URI.create("https://cdn.example.com/p/2.webp");

  private final FakeClock clock = new FakeClock(90000);
  private final RecordingSink sink = new RecordingSink();
  private final BKBPicassoAdapter adapter = new BKBPicassoAdapter(clock);

  @Before
  @After
  public void forgetVersions() {
    BKBLibraryVersions.clear();
  }

  @Test
  public void aBuilderWithoutAListenerGetsOneAndIsDegradedToFailuresOnly() {
    Picasso.Builder builder = new Picasso.Builder();
    BKBLibraryVersions.register("picasso", "2.8");

    BKBAdapterStatus status = adapter.install(builder, sink);

    assertEquals(BKBAdapterStatus.DEGRADED, status.state);
    assertEquals("2.8", status.version);
    assertTrue(status.reason.contains("failures"));
    assertNotNull(builder.currentListener());
  }

  @Test
  public void installingTwiceOnOneBuilderKeepsTheFirstListenerAndTheFirstAnswer() {
    Picasso.Builder builder = new Picasso.Builder();

    BKBAdapterStatus first = adapter.install(builder, sink);
    Picasso.Listener listener = builder.currentListener();
    BKBAdapterStatus second = adapter.install(builder, sink);

    assertSame(listener, builder.currentListener());
    assertSame(first, second);
  }

  @Test
  public void anAppListenerIsNeverReplaced() {
    Picasso.Builder builder = new Picasso.Builder();
    Picasso.Listener appListener = new Picasso.Listener() {
      @Override
      public void onImageLoadFailed(Picasso picasso, Object uri, Exception exception) { }
    };
    builder.listener(appListener);

    BKBAdapterStatus status = adapter.install(builder, sink);

    assertEquals(BKBAdapterStatus.DEGRADED, status.state);
    assertTrue(status.reason.contains("the app set its own listener"));
    assertSame(appListener, builder.currentListener());
  }

  @Test
  public void aBuilderWithoutAListenerMethodIsOkHttpLevelOnly() {
    BKBAdapterStatus status = adapter.install(new Object(), sink);

    assertEquals(BKBAdapterStatus.DEGRADED, status.state);
    assertEquals("Picasso: OkHttp level only", status.reason);
  }

  @Test
  public void aFailureIsReportedWithUrlAndMessage() throws Exception {
    Picasso.Builder builder = new Picasso.Builder();
    adapter.install(builder, sink);

    builder.currentListener().onImageLoadFailed(null, URL, new java.io.IOException("404 Not Found"));

    JSONObject item = sink.all().get(0);
    assertEquals(URL.toString(), item.getString("url"));
    assertEquals(90000L, item.getLong("endedAt"));
    assertEquals(90000L - BKBPicassoAdapter.LOOKBACK_MS, item.getLong("startedAt"));
    assertEquals("picasso", item.getJSONObject("library").getString("id"));
    assertTrue(item.getString("error").contains("404 Not Found"));
  }

  @Test
  public void aFailureWithoutAUriOrWithAFileUriIsIgnored() {
    Picasso.Builder builder = new Picasso.Builder();
    adapter.install(builder, sink);

    builder.currentListener().onImageLoadFailed(null, null, new Exception("x"));
    builder.currentListener().onImageLoadFailed(null, URI.create("file:///a.png"), new Exception("x"));
    builder.currentListener().onImageLoadFailed(null, URL, null);

    assertEquals(1, sink.all().size());
  }

  @Test
  public void aPicassoWithoutAListenerClassIsOkHttpLevelOnly() {
    Object notPicasso = new java.util.ArrayList<Object>();

    assertEquals(BKBAdapterStatus.DEGRADED, adapter.install(notPicasso, sink).state);
  }
}
