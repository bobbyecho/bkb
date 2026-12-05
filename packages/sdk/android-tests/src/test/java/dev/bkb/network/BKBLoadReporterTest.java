package dev.bkb.network;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.json.JSONObject;
import org.junit.Test;

public class BKBLoadReporterTest {
  private final FakeClock clock = new FakeClock(1000);
  private final RecordingSink sink = new RecordingSink();
  private final BKBLoadReporter reporter = new BKBLoadReporter("glide", "5.0.5", sink, clock);

  private static BKBImageLoad load(String url) {
    return new BKBImageLoad(url, 900, 1000);
  }

  @Test
  public void anImageLoadItemHasTheBridgeShape() throws Exception {
    BKBImageLoad full = load("https://cdn.example.com/a.jpg")
        .target(400, 300)
        .decoded(new long[] {400, 300, 480000})
        .error("boom");

    assertTrue(reporter.report(full));

    JSONObject item = sink.all().get(0);
    assertEquals("image-load", item.getString("kind"));
    assertEquals("https://cdn.example.com/a.jpg", item.getString("url"));
    assertEquals(900L, item.getLong("startedAt"));
    assertEquals(1000L, item.getLong("endedAt"));
    assertEquals("glide", item.getJSONObject("library").getString("id"));
    assertEquals("5.0.5", item.getJSONObject("library").getString("version"));
    assertEquals(400, item.getJSONObject("target").getInt("width"));
    assertEquals(300, item.getJSONObject("target").getInt("height"));
    assertEquals(480000L, item.getJSONObject("decoded").getLong("bytes"));
    assertEquals("boom", item.getString("error"));
  }

  @Test
  public void unknownValuesAreLeftOutNeverZero() throws Exception {
    BKBImageLoad bare = load("https://cdn.example.com/a.jpg")
        .target(0, 300)
        .target(-5, -5)
        .decoded(new long[] {0, 10, 10})
        .decoded(new long[] {10, 10, -1})
        .decoded(null)
        .error("");

    reporter.report(bare);

    JSONObject item = sink.all().get(0);
    assertFalse(item.has("target"));
    assertFalse(item.has("decoded"));
    assertFalse(item.has("error"));
  }

  @Test
  public void aVersionRegisteredLaterFromTheBuildAssetIsUsedAtReportTime() throws Exception {
    BKBLibraryVersions.clear();
    BKBLoadReporter early = new BKBLoadReporter("fresco", null, sink, clock);

    BKBLibraryVersions.registerFromAsset(
        "{\"libraries\":[{\"id\":\"fresco\",\"version\":\"2.6.0\"}],\"okhttp\":\"4.9.3\"}");
    early.report(load("https://cdn.example.com/a.jpg"));

    assertEquals("2.6.0", sink.all().get(0).getJSONObject("library").getString("version"));
    BKBLibraryVersions.registerFromAsset(null);
    BKBLibraryVersions.registerFromAsset("not json");
    BKBLibraryVersions.clear();
  }

  @Test
  public void aMissingLibraryVersionIsLeftOut() throws Exception {
    new BKBLoadReporter("coil", null, sink, clock).report(load("https://cdn.example.com/a.jpg"));

    assertFalse(sink.all().get(0).getJSONObject("library").has("version"));
  }

  @Test
  public void onlyNetworkUrlsAreReportedAndNothingIsCountedForThem() {
    assertFalse(reporter.report(load(null)));
    assertFalse(reporter.report(load("file:///sdcard/a.jpg")));
    assertFalse(reporter.report(load("res://app/12")));
    assertFalse(reporter.report(new BKBImageLoad("https://a/b", 2000, 1000)));

    assertEquals(0, sink.all().size());
    assertEquals(0, reporter.dropped());
  }

  @Test
  public void aDisabledSinkReceivesNothing() {
    BKBLoadReporter off = new BKBLoadReporter("glide", null, new RecordingSink(false), clock);

    assertFalse(off.report(load("https://cdn.example.com/a.jpg")));
    assertEquals(0, off.dropped());
  }

  @Test
  public void theUrlAndTheErrorAreCappedLikeTheInterceptorCapsThem() throws Exception {
    StringBuilder longUrl = new StringBuilder("https://cdn.example.com/");
    while (longUrl.length() < 3000) longUrl.append('a');
    String longError = new String(new char[2000]).replace('\0', 'e');

    reporter.report(load(longUrl.toString()).error(longError));

    JSONObject item = sink.all().get(0);
    assertEquals(BKBNetworkExchange.MAX_URL_LENGTH, item.getString("url").length());
    assertEquals(BKBImageLoad.MAX_ERROR_LENGTH, item.getString("error").length());
  }

  @Test
  public void thePerSecondCapRefusesTheExcessAndCountsIt() {
    for (int index = 0; index < BKBLoadReporter.MAX_PER_SECOND + 30; index++) {
      reporter.report(load("https://cdn.example.com/" + index + ".jpg"));
    }

    assertEquals(BKBLoadReporter.MAX_PER_SECOND, sink.all().size());
    assertEquals(30, reporter.dropped());
  }

  @Test
  public void theCapStartsAgainInTheNextWindow() {
    for (int index = 0; index < BKBLoadReporter.MAX_PER_SECOND + 5; index++) {
      reporter.report(load("https://cdn.example.com/a.jpg"));
    }
    clock.now += BKBLoadReporter.WINDOW_MS;

    assertTrue(reporter.report(load("https://cdn.example.com/b.jpg")));
    assertEquals(BKBLoadReporter.MAX_PER_SECOND + 1, sink.all().size());
    assertEquals(5, reporter.dropped());
  }

  @Test
  public void aClockThatGoesBackwardsOpensANewWindow() {
    for (int index = 0; index < BKBLoadReporter.MAX_PER_SECOND; index++) {
      reporter.report(load("https://cdn.example.com/a.jpg"));
    }
    clock.now -= 10;

    assertTrue(reporter.report(load("https://cdn.example.com/b.jpg")));
  }
}
