package dev.bkb.network;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

import java.io.IOException;
import okhttp3.HttpUrl;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;
import okhttp3.mockwebserver.MockResponse;
import okhttp3.mockwebserver.MockWebServer;
import okhttp3.mockwebserver.SocketPolicy;
import okio.Buffer;
import org.json.JSONObject;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;

public class BKBNetworkInterceptorTest {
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

  private static OkHttpClient clientWith(RecordingSink sink) {
    OkHttpClient.Builder builder = new OkHttpClient.Builder();
    BKBNetworkInterceptor.addTo(builder, sink);
    return builder.build();
  }

  private static Response get(OkHttpClient client, Request request) throws IOException {
    return client.newCall(request).execute();
  }

  private Request requestFor(String path) {
    return new Request.Builder().url(server.url(path)).build();
  }

  @Test
  public void reportsStartAtOnceAndEndOnlyWhenTheBodyIsRead() throws Exception {
    server.enqueue(new MockResponse().setBody("hello"));
    RecordingSink sink = new RecordingSink();
    Response response = get(clientWith(sink), requestFor("/text"));
    assertEquals(1, sink.all().size());
    assertEquals("start", sink.all().get(0).getString("phase"));
    assertEquals("hello", response.body().string());
    JSONObject end = sink.phase("end");
    assertEquals("response", end.getString("outcome"));
    assertEquals("load", end.getString("boundary"));
    assertEquals(200, end.getInt("status"));
    assertEquals(5, end.getLong("bytes"));
    assertEquals("http/1.1", end.getString("protocol"));
    assertEquals("network", end.getString("httpCache"));
    assertTrue(end.getDouble("ttfbMs") <= end.getDouble("durationMs"));
    assertEquals(sink.phase("start").getString("requestId"), end.getString("requestId"));
  }

  @Test
  public void keepsTheUrlWholeWithQueryFragmentAndUserInfo() throws Exception {
    server.enqueue(new MockResponse().setBody("x"));
    RecordingSink sink = new RecordingSink();
    HttpUrl url = server.url("/img/a.png?w=400&sig=abc#part").newBuilder().username("user").password("pw").build();
    get(clientWith(sink), new Request.Builder().url(url).build()).body().string();
    String reported = sink.phase("start").getString("url");
    assertEquals(url.toString(), reported);
    assertTrue(reported.contains("user:pw@"));
    assertTrue(reported.contains("?w=400&sig=abc#part"));
    assertEquals(reported, sink.phase("end").getString("url"));
  }

  @Test
  public void capsAVeryLongUrlAt2048Characters() throws Exception {
    server.enqueue(new MockResponse().setBody("x"));
    RecordingSink sink = new RecordingSink();
    StringBuilder path = new StringBuilder("/p?q=");
    for (int i = 0; i < 3000; i++) path.append('a');
    get(clientWith(sink), requestFor(path.toString())).body().string();
    assertEquals(2048, sink.phase("start").getString("url").length());
  }

  @Test
  public void capsHeadersAt32NamesWith128And256Characters() throws Exception {
    MockResponse reply = new MockResponse().setBody("x");
    for (int i = 0; i < 40; i++) reply.addHeader("X-Header-" + i, "value-" + i);
    reply.addHeader(repeat('N', 200), repeat('V', 300));
    server.enqueue(reply);
    RecordingSink sink = new RecordingSink();
    Request request = new Request.Builder().url(server.url("/h"))
        .header("Authorization", "Bearer secret").header("X-Req", "1").build();
    get(clientWith(sink), request).body().string();
    JSONObject headers = sink.phase("end").getJSONObject("responseHeaders");
    assertEquals(32, headers.length());
    assertEquals("value-0", headers.getString("x-header-0"));
    assertFalse(headers.has("x-header-39"));
    JSONObject sent = sink.phase("start").getJSONObject("requestHeaders");
    assertEquals("Bearer secret", sent.getString("authorization"));
  }

  @Test
  public void truncatesLongNamesAndValuesAndJoinsRepeatedHeaders() throws Exception {
    server.enqueue(new MockResponse().addHeader(repeat('N', 200), repeat('V', 300))
        .addHeader("X-Many", "a").addHeader("X-Many", "b").setBody("x"));
    RecordingSink sink = new RecordingSink();
    get(clientWith(sink), requestFor("/h")).body().string();
    JSONObject headers = sink.phase("end").getJSONObject("responseHeaders");
    assertEquals(repeat('V', 256), headers.getString(repeat('n', 128)));
    assertEquals("a, b", headers.getString("x-many"));
  }

  @Test
  public void marksImagesAndReadsTheirFactsFromTheFirstBytes() throws Exception {
    byte[] png = ImageBytes.png(640, 480, 6);
    server.enqueue(new MockResponse().addHeader("Content-Type", "image/png").setBody(new Buffer().write(png)));
    RecordingSink sink = new RecordingSink();
    Request request = new Request.Builder().url(server.url("/a.png")).header("Accept", "image/webp,image/png,*/*;q=0.8").build();
    get(clientWith(sink), request).body().bytes();
    assertEquals("image", sink.phase("start").getString("hint"));
    JSONObject end = sink.phase("end");
    assertEquals("image", end.getString("hint"));
    JSONObject image = end.getJSONObject("image");
    assertEquals("image/png", image.getString("mime"));
    assertEquals("png", image.getString("format"));
    assertEquals(640, image.getInt("width"));
    assertEquals(480, image.getInt("height"));
    assertTrue(image.getBoolean("hasAlpha"));
    assertEquals(png.length, end.getLong("bytes"));
  }

  @Test
  public void anImageContentTypeAloneMarksTheEndEventAndUnknownBytesGiveFormatUnknown() throws Exception {
    server.enqueue(new MockResponse().addHeader("Content-Type", "image/x-weird").setBody("not an image"));
    RecordingSink sink = new RecordingSink();
    get(clientWith(sink), requestFor("/w")).body().string();
    assertFalse(sink.phase("start").has("hint"));
    JSONObject end = sink.phase("end");
    assertEquals("image", end.getString("hint"));
    assertEquals("unknown", end.getJSONObject("image").getString("format"));
    assertFalse(end.getJSONObject("image").has("width"));
  }

  @Test
  public void aNonImageHasNoImageObjectAndNoCapturedBytes() throws Exception {
    server.enqueue(new MockResponse().addHeader("Content-Type", "application/json").setBody("{}"));
    RecordingSink sink = new RecordingSink();
    get(clientWith(sink), requestFor("/j")).body().string();
    JSONObject end = sink.phase("end");
    assertFalse(end.has("image"));
    assertFalse(end.has("hint"));
  }

  @Test
  public void headRequestsAndEmptyBodiesEndAtHeaders() throws Exception {
    server.enqueue(new MockResponse().addHeader("Content-Length", "50"));
    server.enqueue(new MockResponse().setResponseCode(204));
    RecordingSink sink = new RecordingSink();
    OkHttpClient client = clientWith(sink);
    get(client, new Request.Builder().url(server.url("/h")).head().build()).close();
    get(client, requestFor("/e")).close();
    for (JSONObject end : sink.phases("end")) {
      assertEquals("headers", end.getString("boundary"));
      assertFalse(end.has("bytes"));
    }
    assertEquals(2, sink.phases("end").size());
  }

  @Test
  public void eventStreamsEndAtHeaders() throws Exception {
    server.enqueue(new MockResponse().addHeader("Content-Type", "text/event-stream").setBody("data: 1\n\n"));
    RecordingSink sink = new RecordingSink();
    get(clientWith(sink), requestFor("/sse")).close();
    assertEquals("headers", sink.phase("end").getString("boundary"));
  }

  @Test
  public void switchingProtocolsResponsesAreNotTapped() {
    Request request = requestFor("/ws");
    Response upgrade = new Response.Builder().request(request).protocol(okhttp3.Protocol.HTTP_1_1)
        .code(101).message("Switching Protocols").body(okhttp3.ResponseBody.create(null, "x")).build();
    assertFalse(BKBNetworkExchange.shouldTap(upgrade));
  }

  @Test
  public void requestsTaggedWithAnIntegerBelongToTheJavaScriptHook() throws Exception {
    server.enqueue(new MockResponse().setBody("x"));
    RecordingSink sink = new RecordingSink();
    Request request = new Request.Builder().url(server.url("/js")).tag(Integer.valueOf(7)).build();
    get(clientWith(sink), request).body().string();
    assertTrue(sink.all().isEmpty());
  }

  @Test
  public void aDisabledSinkSeesNothingAndTheBodyIsUntouched() throws Exception {
    server.enqueue(new MockResponse().setBody("plain"));
    RecordingSink sink = new RecordingSink(false);
    assertEquals("plain", get(clientWith(sink), requestFor("/off")).body().string());
    assertTrue(sink.all().isEmpty());
  }

  private static String repeat(char value, int count) {
    StringBuilder text = new StringBuilder();
    for (int i = 0; i < count; i++) text.append(value);
    return text.toString();
  }
}
