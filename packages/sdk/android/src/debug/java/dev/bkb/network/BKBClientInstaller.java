package dev.bkb.network;

import com.facebook.react.modules.network.OkHttpClientFactory;
import com.facebook.react.modules.network.OkHttpClientProvider;
import okhttp3.OkHttpClient;

// Layer 0: React Native builds one shared client (the networking module, Fresco and expo-image
// all use it) from a factory. Wrapping the factory keeps any factory the app already set.
final class BKBClientInstaller {
  private static boolean installed;

  private BKBClientInstaller() { }

  static synchronized void installOnSharedClients() {
    if (installed) return;
    installed = true;
    final OkHttpClientFactory base = new OkHttpClientFactory() {
      @Override
      public OkHttpClient createNewNetworkModuleClient() {
        return OkHttpClientProvider.createClientBuilder().build();
      }
    };
    OkHttpClientProvider.setOkHttpClientFactory(new OkHttpClientFactory() {
      @Override
      public OkHttpClient createNewNetworkModuleClient() {
        OkHttpClient.Builder builder = base.createNewNetworkModuleClient().newBuilder();
        BKBNetworkInterceptor.addTo(builder, BKBNetworkModule.sink());
        return builder.build();
      }
    });
  }
}
