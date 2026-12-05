#!/bin/sh
# THROWAWAY SPIKE (BKB-224). Copies the library under test, plus the spike hooks and jar, into
# a fixture's installed @bkbdev/core copy (the autolinked Gradle project).
# Usage: spike-install.sh <fixture-dir> [spike [expo-plugin]]
#   (no mode)          the library as it is in packages/sdk/android
#   spike              plus the hooks, the transform jar, the apply-from script and temporary patches
#   spike expo-plugin  plus the Gradle plugin form and expo-module.config.json (Expo fixture only)
set -eu
here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/../../.." && pwd)
target="$1/node_modules/@bkbdev/core/android"
rsync -a --delete --exclude build "$root/packages/sdk/android/" "$target/"
if [ "${2:-}" = "spike" ]; then
  cp "$here/android-debug/BKBHooks.java" "$target/src/debug/java/dev/bkb/network/"
  cp "$here/bkb-instrument.gradle" "$target/"
  cp "$here/transform/build/libs/bkb-instrument.jar" "$target/"
  cp "$here/android-debug/BKBSpike.java" "$target/src/debug/java/dev/bkb/network/"
  dir="$target/src/debug/java/dev/bkb/network"
  # Temporary patches of the fixture's copy: a log of every batch, a tap switch and the benchmark.
  perl -0pi -e 's|(private static boolean emitBatch\(List<JSONObject> batch\) \{\n)|$1    if (BKBSpike.logBatches) android.util.Log.i("BKB", "SPIKE batch " + batch);\n|' "$dir/BKBNetworkModule.java"
  perl -0pi -e 's|(  // Required by React Native.s event-emitter contract)|  \@ReactMethod\n  public void spikeConfigure(boolean tap, boolean log) {\n    BKBSpike.configure(tap, log);\n  }\n\n  \@ReactMethod\n  public void spikeBench(final Promise promise) {\n    new Thread() {\n      \@Override\n      public void run() {\n        promise.resolve(BKBSpike.bench());\n      }\n    }.start();\n  }\n\n$1|' "$dir/BKBNetworkModule.java"
  perl -0pi -e 's|(static boolean shouldTap\(Response received\) \{\n)|$1    if (!BKBSpike.tapEnabled) return false;\n|' "$dir/BKBNetworkExchange.java"
  if [ "${3:-}" = "expo-plugin" ]; then
    plugin="$target/bkb-network-gradle-plugin"
    mkdir -p "$plugin/src/main/java/dev/bkb/instrument"
    cp "$here/expo-plugin/build.gradle" "$here/expo-plugin/settings.gradle" "$plugin/"
    grep -v "srcDir '../transform" "$plugin/build.gradle" > "$plugin/build.gradle.tmp" && mv "$plugin/build.gradle.tmp" "$plugin/build.gradle"
    cp "$here"/expo-plugin/src/main/java/dev/bkb/instrument/*.java \
      "$here"/transform/src/main/java/dev/bkb/instrument/*.java "$plugin/src/main/java/dev/bkb/instrument/"
    cp "$here/expo-plugin/expo-module.config.json" "$1/node_modules/@bkbdev/core/"
  fi
fi
