package dev.bkb.network;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

import java.io.File;
import java.io.IOException;
import okhttp3.Cache;
import okhttp3.Call;
import okhttp3.Interceptor;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;
import okhttp3.mockwebserver.MockResponse;
import okhttp3.mockwebserver.MockWebServer;
import okhttp3.mockwebserver.SocketPolicy;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.After;
import org.junit.Before;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

// Redirects, failures, the HTTP cache, early closing and the idempotent install.
public class BKBNetworkInterceptorFlowTest {
  @Rule public TemporaryFolder folder = new TemporaryFolder();
  private MockWebServer server;

  @Before
  public void startServer() throws IOException {
    server = new MockWebServer();
    server.start();
  }

  @After
  public void stopServer() throws IOException {
    server.shutdown();
  }

  private static OkHttpClient.Builder builderWith(RecordingSink sink) {
    OkHttpClient.Builder builder = new OkHttpClient.Builder();
    BKBNetworkInterceptor.addTo(builder, sink);
    return builder;
  }

  private Request requestFor(String path) {
    return new Request.Builder().url(server.url(path)).build();
  }

  @Test
  public void reportsTheRedirectChainAndTheFinalUrl() throws Exception {
    server.enqueue(new MockResponse().setResponseCode(302).addHeader("Location", "/second"));
    server.enqueue(new MockResponse().setResponseCode(301).addHeader("Location", "/final"));
    server.enqueue(new MockResponse().setBody("done"));
    RecordingSink sink = new RecordingSink();
    builderWith(sink).build().newCall(requestFor("/first")).execute().body().string();
    JSONObject end = sink.phase("end");
    assertTrue(end.getBoolean("redirected"));
    assertEquals(server.url("/final").toString(), end.getString("responseUrl"));
    JSONArray hops = end.getJSONArray("redirects");
    assertEquals(2, hops.length());
    assertEquals(server.url("/first").toString(), hops.getJSONObject(0).getString("url"));
    assertEquals(302, hops.getJSONObject(0).getInt("status"));
    assertEquals(301, hops.getJSONObject(1).getInt("status"));
    assertEquals(1, sink.phases("start").size());
  }

  @Test
  public void aPlainResponseHasNoRedirectsKey() throws Exception {
    server.enqueue(new MockResponse().setBody("x"));
    RecordingSink sink = new RecordingSink();
    builderWith(sink).build().newCall(requestFor("/a")).execute().body().string();
    assertFalse(sink.phase("end").getBoolean("redirected"));
    assertFalse(sink.phase("end").has("redirects"));
  }

  @Test
  public void aConnectionFailureEndsWithOutcomeErrorAtHeaders() throws Exception {
    server.enqueue(new MockResponse().setSocketPolicy(SocketPolicy.DISCONNECT_AT_START));
    RecordingSink sink = new RecordingSink();
    try {
      builderWith(sink).retryOnConnectionFailure(false).build().newCall(requestFor("/x")).execute();
      fail("expected an IOException");
    } catch (IOException expected) {
      JSONObject end = sink.phase("end");
      assertEquals("error", end.getString("outcome"));
      assertEquals("headers", end.getString("boundary"));
      assertFalse(end.has("status"));
      assertTrue(end.getString("error").length() > 0);
    }
  }

  @Test
  public void aCancelledCallEndsWithOutcomeAbort() throws Exception {
    server.enqueue(new MockResponse().setBody("x"));
    RecordingSink sink = new RecordingSink();
    Call call = builderWith(sink).build().newCall(requestFor("/c"));
    call.cancel();
    try {
      call.execute();
      fail("expected an IOException");
    } catch (IOException expected) {
      assertEquals("abort", sink.phase("end").getString("outcome"));
    }
  }

  @Test
  public void closingTheBodyEarlyEndsOnceAsAbortWithStatusAndPartialBytes() throws Exception {
    byte[] big = new byte[500000];
    server.enqueue(new MockResponse().setBody(new okio.Buffer().write(big))
        .throttleBody(100000, 200, java.util.concurrent.TimeUnit.MILLISECONDS));
    RecordingSink sink = new RecordingSink();
    Response response = builderWith(sink).build().newCall(requestFor("/big")).execute();
    response.body().source().readByteArray(1000);
    response.close();
    response.close();
    JSONObject end = sink.phase("end");
    assertEquals("abort", end.getString("outcome"));
    assertEquals(200, end.getInt("status"));
    assertTrue(end.getLong("bytes") < big.length);
    assertEquals("load", end.getString("boundary"));
  }

  @Test
  public void anErrorResponseClosedUnreadStillEndsAsAResponseWithItsStatus() throws Exception {
    server.enqueue(new MockResponse().setResponseCode(404).setBody("not here"));
    RecordingSink sink = new RecordingSink();
    Response response = builderWith(sink).build().newCall(requestFor("/missing")).execute();
    response.close();
    JSONObject end = sink.phase("end");
    assertEquals("response", end.getString("outcome"));
    assertEquals(404, end.getInt("status"));
    assertEquals("load", end.getString("boundary"));
    assertEquals(1, sink.phases("end").size());
  }

  @Test
  public void exactlyOneEndEventWhateverTheReader() throws Exception {
    server.enqueue(new MockResponse().setBody("some body"));
    RecordingSink sink = new RecordingSink();
    Response response = builderWith(sink).build().newCall(requestFor("/once")).execute();
    response.body().string();
    response.close();
    response.body().close();
    assertEquals(1, sink.phases("end").size());
    assertEquals(1, sink.phases("start").size());
  }

  @Test
  public void reportsCacheHitsAndRevalidations() throws Exception {
    server.enqueue(new MockResponse().addHeader("Cache-Control", "max-age=60").setBody("cached"));
    server.enqueue(new MockResponse().addHeader("ETag", "\"v1\"").addHeader("Cache-Control", "max-age=0").setBody("fresh"));
    server.enqueue(new MockResponse().setResponseCode(304).addHeader("ETag", "\"v1\""));
    RecordingSink sink = new RecordingSink();
    OkHttpClient client = builderWith(sink).cache(new Cache(folder.newFolder(), 1 << 20)).build();
    for (String path : new String[] {"/hit", "/hit", "/etag", "/etag"}) {
      client.newCall(requestFor(path)).execute().body().string();
    }
    java.util.List<JSONObject> ends = sink.phases("end");
    assertEquals("network", ends.get(0).getString("httpCache"));
    assertEquals("cache", ends.get(1).getString("httpCache"));
    assertEquals("network", ends.get(2).getString("httpCache"));
    assertEquals("conditional", ends.get(3).getString("httpCache"));
  }

  @Test
  public void addingTheInterceptorTwiceKeepsOne() {
    RecordingSink sink = new RecordingSink();
    OkHttpClient.Builder builder = builderWith(sink);
    BKBNetworkInterceptor.addTo(builder, sink);
    BKBNetworkInterceptor.addTo(builder.build().newBuilder(), sink);
    int count = 0;
    for (Interceptor interceptor : builder.interceptors()) {
      if (interceptor instanceof BKBNetworkInterceptor) count++;
    }
    assertEquals(1, count);
  }

  @Test
  public void aRebuiltClientDoesNotDuplicateEvents() throws Exception {
    server.enqueue(new MockResponse().setBody("x"));
    RecordingSink sink = new RecordingSink();
    OkHttpClient.Builder derived = builderWith(sink).build().newBuilder();
    BKBNetworkInterceptor.addTo(derived, sink);
    derived.build().newCall(requestFor("/dup")).execute().body().string();
    assertEquals(1, sink.phases("start").size());
    assertEquals(1, sink.phases("end").size());
  }
}
