package dev.bkb.network;

import com.facebook.react.bridge.NativeModule;
import com.facebook.react.bridge.ReactApplicationContext;
import java.util.Collections;
import java.util.List;

final class BKBNetworkCapture {
  static List<NativeModule> modules(ReactApplicationContext context) {
    BKBNetworkInterceptor.installOnSharedClients();
    return Collections.singletonList(new BKBNetworkModule(context));
  }
}
