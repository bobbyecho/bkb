package dev.bkb.network;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;

public class BKBCoverageTest {
  private static final String ASSET =
      "{\"libraries\":[{\"id\":\"fresco\",\"version\":\"2.5.0\",\"artifact\":\"x:fresco\"},"
      + "{\"id\":\"picasso\",\"version\":\"2.8\",\"artifact\":\"x:picasso\"},"
      + "{\"id\":\"glide\",\"version\":\"5.0.5\",\"artifact\":\"x:glide\"}],\"okhttp\":\"4.9.3\"}";
  private static final BKBCoverage.Probe NOTHING = new BKBCoverage.Probe() {
    @Override
    public boolean isPresent(String className) {
      return false;
    }
  };

  private static final List<BKBAdapterStatus> NO_STATUSES = Collections.emptyList();

  private static JSONObject library(JSONObject coverage, String id) throws Exception {
    JSONArray libraries = coverage.getJSONArray("libraries");
    for (int index = 0; index < libraries.length(); index++) {
      if (id.equals(libraries.getJSONObject(index).getString("id"))) return libraries.getJSONObject(index);
    }
    throw new AssertionError("no entry for " + id + " in " + coverage);
  }

  private static Set<String> reached(String... ids) {
    return new HashSet<String>(Arrays.asList(ids));
  }

  @Test
  public void aDetectedLibraryWithNoHookIsNotHookedAndCarriesTheFix() throws Exception {
    JSONObject coverage = BKBCoverage.build(ASSET, false, reached(), NO_STATUSES, NOTHING, 0);
    JSONObject fresco = library(coverage, "fresco");
    assertEquals("not-hooked", fresco.getString("state"));
    assertEquals("2.5.0", fresco.getString("version"));
    assertTrue(fresco.getBoolean("detected"));
    assertEquals(BKBCoverage.FIX, fresco.getString("reason"));
    assertFalse(coverage.getBoolean("okhttpHooked"));
    assertEquals("4.9.3", coverage.getString("okhttp"));
  }

  @Test
  public void anAdapterStatusDecidesTheStateAndNothingMoreIsClaimed() throws Exception {
    List<BKBAdapterStatus> statuses = Arrays.asList(
        new BKBAdapterStatus("fresco", "2.5.0", BKBAdapterStatus.HOOKED, "Request listener added"),
        new BKBAdapterStatus("glide", null, BKBAdapterStatus.DEGRADED, "No addGlobalRequestListener"));
    JSONObject coverage = BKBCoverage.build(ASSET, true, reached("fresco", "glide"), statuses, NOTHING, 3);
    assertEquals("hooked", library(coverage, "fresco").getString("state"));
    assertEquals("Request listener added", library(coverage, "fresco").getString("reason"));
    assertEquals("degraded", library(coverage, "glide").getString("state"));
    assertEquals(3, coverage.getLong("dropped"));
  }

  @Test
  public void picassoIsHookedAtTheOkHttpLevelOnlyWhenTheOkHttpHookRan() throws Exception {
    JSONObject hooked = BKBCoverage.build(ASSET, true, reached(), NO_STATUSES, NOTHING, 0);
    assertEquals("hooked", library(hooked, "picasso").getString("state"));
    assertEquals("OkHttp level only", library(hooked, "picasso").getString("reason"));
    JSONObject plain = BKBCoverage.build(ASSET, false, reached(), NO_STATUSES, NOTHING, 0);
    assertEquals("not-hooked", library(plain, "picasso").getString("state"));
  }

  @Test
  public void aHookThatRanWithoutAnAdapterIsDegradedAndAnUnbuiltLibraryIsNotHooked() throws Exception {
    JSONObject coverage = BKBCoverage.build(ASSET, true, reached("fresco"), NO_STATUSES, NOTHING, 0);
    assertEquals("degraded", library(coverage, "fresco").getString("state"));
    JSONObject glide = library(coverage, "glide");
    assertEquals("not-hooked", glide.getString("state"));
    assertTrue(glide.getString("reason").contains("first loads an image"));
  }

  @Test
  public void withoutTheAssetPresenceComesFromTheClassProbes() throws Exception {
    BKBCoverage.Probe coilOnly = new BKBCoverage.Probe() {
      @Override
      public boolean isPresent(String className) {
        return className.equals("coil3.ImageLoader");
      }
    };
    JSONObject coverage = BKBCoverage.build(null, false, reached(), NO_STATUSES, coilOnly, 0);
    assertEquals(1, coverage.getJSONArray("libraries").length());
    JSONObject coil = library(coverage, "coil");
    assertFalse(coil.has("version"));
    assertEquals("not-hooked", coil.getString("state"));
    assertFalse(coverage.has("okhttp"));
  }

  @Test
  public void anUnreadableAssetAndLongReasonsAreBounded() throws Exception {
    StringBuilder long_ = new StringBuilder();
    for (int index = 0; index < 1000; index++) long_.append('x');
    List<BKBAdapterStatus> statuses = Collections.singletonList(
        new BKBAdapterStatus("coil", "2.0.0", BKBAdapterStatus.DEGRADED, long_.toString()));
    JSONObject coverage = BKBCoverage.build("{not json", false, reached(), statuses, NOTHING, 0);
    assertEquals(BKBCoverage.MAX_REASON, library(coverage, "coil").getString("reason").length());
    assertEquals("2.0.0", library(coverage, "coil").getString("version"));
  }
}
