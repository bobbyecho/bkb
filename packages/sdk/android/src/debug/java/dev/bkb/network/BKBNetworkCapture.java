package dev.bkb.network;

import com.facebook.react.bridge.NativeModule;
import com.facebook.react.bridge.ReactApplicationContext;
import java.util.Collections;
import java.util.List;

final class BKBNetworkCapture {
  static List<NativeModule> modules(ReactApplicationContext context) {
    BKBNetworkInterceptor.installOnSharedClients();
    // Explicit type argument: Java 7 (the AGP 4.0 library default) does not infer it from the return type.
    return Collections.<NativeModule>singletonList(new BKBNetworkModule(context));
  }
}
