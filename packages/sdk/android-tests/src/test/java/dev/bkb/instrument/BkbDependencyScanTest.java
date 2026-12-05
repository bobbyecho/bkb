package dev.bkb.instrument;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.util.Arrays;
import java.util.HashSet;
import org.junit.Test;

public class BkbDependencyScanTest {
  private static BkbDependencyScan.Result scan(String... coordinates) {
    return BkbDependencyScan.scan(new HashSet<String>(Arrays.asList(coordinates)));
  }

  @Test
  public void findsEachLibraryAndOkHttpWithTheirVersions() {
    BkbDependencyScan.Result result = scan(
        "com.facebook.fresco:fresco:2.5.0", "com.facebook.fresco:imagepipeline:2.5.0",
        "com.github.bumptech.glide:glide:4.16.0", "io.coil-kt:coil:2.0.0",
        "com.squareup.picasso:picasso:2.8", "com.squareup.okhttp3:okhttp:4.9.3", "other:thing:1");
    assertEquals(4, result.libraries.size());
    assertEquals("fresco", result.libraries.get(0).id);
    assertEquals("2.5.0", result.libraries.get(0).version);
    assertEquals("com.facebook.fresco:fresco", result.libraries.get(0).artifact);
    assertEquals("glide", result.libraries.get(1).id);
    assertEquals("coil", result.libraries.get(2).id);
    assertEquals("picasso", result.libraries.get(3).id);
    assertEquals("4.9.3", result.okhttpVersion);
  }

  @Test
  public void anAppWithoutImageLibrariesGetsAnEmptyListAndNoOkHttp() {
    BkbDependencyScan.Result result = scan("androidx.core:core:1.9.0");
    assertTrue(result.libraries.isEmpty());
    assertNull(result.okhttpVersion);
  }

  @Test
  public void coil3AndAComposeOnlyCoil2AreBothCoil() {
    assertEquals("3.0.4", scan("io.coil-kt.coil3:coil:3.0.4").libraries.get(0).version);
    BkbDependencyScan.Result compose = scan("io.coil-kt:coil-compose:2.7.0");
    assertEquals("coil", compose.libraries.get(0).id);
    assertEquals("io.coil-kt:coil-compose", compose.libraries.get(0).artifact);
    assertEquals("2.7.0", compose.libraries.get(0).version);
  }

  @Test
  public void aSimilarlyNamedArtifactOfAnotherGroupIsNotALibrary() {
    assertTrue(scan("com.example:glide:1.0", "io.coil-kt-fork:coil:1").libraries.isEmpty());
  }

  @Test
  public void okHttp5IsFoundUnderItsSplitArtifactNames() {
    assertEquals("5.0.0", scan("com.squareup.okhttp3:okhttp-android:5.0.0").okhttpVersion);
    assertEquals("5.0.0", scan("com.squareup.okhttp3:okhttp-jvm:5.0.0").okhttpVersion);
  }

  @Test
  public void theDetectionFileIsStableJsonWithEscapedText() {
    String json = BkbNativeImagesJson.render(scan("com.github.bumptech.glide:glide:4.16.0", "com.squareup.okhttp3:okhttp:3.12.12"));
    assertEquals(
        "{\"libraries\":[{\"id\":\"glide\",\"version\":\"4.16.0\","
            + "\"artifact\":\"com.github.bumptech.glide:glide\"}],\"okhttp\":\"3.12.12\"}\n",
        json);
    assertEquals("{\"libraries\":[]}\n", BkbNativeImagesJson.render(scan()));
    assertTrue(BkbNativeImagesJson.render(scan("com.squareup.picasso:picasso:2\"x\\")).contains("2\\\"x\\\\"));
  }
}
