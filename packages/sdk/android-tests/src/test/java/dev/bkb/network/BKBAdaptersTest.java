package dev.bkb.network;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import com.bumptech.glide.request.RequestListener;
import java.util.ArrayList;
import java.util.List;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;

// The registry runs on process-wide state, so every test names its own builders and looks only
// at the adapter id it uses.
public class BKBAdaptersTest {
  private final RecordingSink sink = new RecordingSink();

  @Before
  @After
  public void forgetVersions() {
    BKBLibraryVersions.clear();
  }

  private static BKBAdapterStatus statusOf(String id) {
    for (BKBAdapterStatus status : BKBAdapters.statuses()) if (status.id.equals(id)) return status;
    return null;
  }

  @Test
  public void everyIdOfThePlanHasAnAdapter() {
    BKBAdapters.install("fresco", new FakeFresco.Builder37(), sink);
    BKBAdapters.install("glide", new FakeGlide.Builder(), sink);
    BKBAdapters.install("coil", new FakeCoil.Builder(), sink);
    BKBAdapters.install("picasso", new com.squareup.picasso.Picasso.Builder(), sink);

    assertEquals(BKBAdapterStatus.HOOKED, statusOf("fresco").state);
    assertEquals(BKBAdapterStatus.HOOKED, statusOf("glide").state);
    assertEquals(BKBAdapterStatus.HOOKED, statusOf("coil").state);
    assertEquals(BKBAdapterStatus.DEGRADED, statusOf("picasso").state);
  }

  @Test
  public void anUnknownIdIsIgnored() {
    BKBAdapters.install("something-else", new Object(), sink);

    assertNull(statusOf("something-else"));
  }

  @Test
  public void aNullBuilderOrSinkNeverThrows() {
    BKBAdapters.install("glide", null, sink);
    BKBAdapters.install("glide", new FakeGlide.Builder(), null);
    BKBAdapters.install(null, new Object(), sink);

    assertNotNull(statusOf("glide"));
  }

  @Test
  public void aSecondInstallOnTheSameBuilderChangesNothing() {
    FakeGlide.Builder builder = new FakeGlide.Builder();

    BKBAdapters.install("glide", builder, sink);
    BKBAdapters.install("glide", builder, sink);

    assertEquals(1, builder.listeners.size());
  }

  @Test
  public void theRateCapDropCountShowsInTheStatusReason() {
    FakeGlide.Builder builder = new FakeGlide.Builder();
    BKBAdapters.install("glide", builder, sink);
    RequestListener<Object> listener = builder.listeners.get(0);

    List<Object> models = new ArrayList<Object>();
    for (int index = 0; index < 1000; index++) models.add("https://cdn.example.com/" + index);
    for (Object model : models) listener.onLoadFailed(null, model, null, true);

    assertTrue(statusOf("glide").reason.endsWith("image-load events dropped by the rate cap"));
  }
}
