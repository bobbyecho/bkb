package dev.bkb.network;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import okhttp3.Interceptor;
import okhttp3.OkHttpClient;
import org.junit.Test;

public class BKBHooksTest {
  private static int bkbInterceptors(OkHttpClient.Builder builder) {
    int count = 0;
    for (Interceptor interceptor : builder.interceptors()) {
      if (interceptor instanceof BKBNetworkInterceptor) count++;
    }
    return count;
  }

  @Test
  public void theOkHttpHookAddsTheInterceptorOnceHoweverOftenItRuns() {
    OkHttpClient.Builder builder = new OkHttpClient.Builder();
    BKBHooks.okHttpClientBuilder(builder);
    BKBHooks.okHttpClientBuilder(builder);
    assertEquals(1, bkbInterceptors(builder));
    assertTrue(BKBHooks.isOkHttpHooked());
  }

  @Test
  public void aBuilderAlreadyCarryingTheInterceptorFromTheFactoryIsLeftAlone() {
    OkHttpClient.Builder builder = new OkHttpClient.Builder();
    BKBNetworkInterceptor.addTo(builder, new RecordingSink());
    BKBHooks.okHttpClientBuilder(builder);
    assertEquals(1, bkbInterceptors(builder));
  }

  @Test
  public void hooksNeverThrowForUnexpectedArguments() {
    BKBHooks.okHttpClientBuilder(null);
    BKBHooks.okHttpClientBuilder("not a builder");
    BKBHooks.adapterBuilder(null, null);
    BKBHooks.adapterBuilder("fresco", new Object());
  }

  @Test
  public void anAdapterHookRecordsThatItRanEvenWithoutAnAdapter() {
    assertFalse(BKBHooks.reachedAdapters().contains("picasso"));
    BKBHooks.adapterBuilder("picasso", new Object());
    assertTrue(BKBHooks.reachedAdapters().contains("picasso"));
  }
}
