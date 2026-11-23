package dev.bkb.network;

import com.facebook.react.bridge.NativeModule;
import com.facebook.react.bridge.ReactApplicationContext;
import java.util.Collections;
import java.util.List;

// Empty on purpose: this build type carries no BKB network capture.
final class BKBNetworkCapture {
  static List<NativeModule> modules(ReactApplicationContext context) {
    return Collections.emptyList();
  }
}
