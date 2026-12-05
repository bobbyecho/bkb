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
  # Temporary logging so a device run shows what the interceptor saw (the library's old module).
  sed -i.bak 's|^  static synchronized void publish(JSONObject event) {|&\n    android.util.Log.i("BKB", "SPIKE event " + event);|' \
    "$target/src/debug/java/dev/bkb/network/BKBNetworkModule.java"
  rm "$target/src/debug/java/dev/bkb/network/BKBNetworkModule.java.bak"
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
