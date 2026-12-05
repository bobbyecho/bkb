#!/bin/sh
# THROWAWAY SPIKE (BKB-224). Build-time cost of the class transform on the RN 0.70 fixture.
# Usage: measure-build.sh <fixture-dir> <port>   (the fixture's android/app/build.gradle must
# already carry the apply line; JAVA_HOME and ANDROID_HOME are set by the caller)
set -eu
fixture="$1"; port="$2"
gradle="$fixture/android/app/build.gradle"
jar="$fixture/node_modules/@bkbdev/core/android/bkb-instrument.jar"
line='apply from: "../../node_modules/@bkbdev/core/android/bkb-instrument.gradle"'
run() {
  (cd "$fixture/android" && ./gradlew :app:clean :app:assembleDebug -PreactNativeDevServerPort="$port" \
    -PreactNativeArchitectures=arm64-v8a --no-daemon --no-build-cache --console=plain 2>&1 \
    | grep -E "^BUILD" | sed "s/^/$1: /")
}
cp "$gradle" "$gradle.keep"
grep -v 'bkb-instrument.gradle' "$gradle.keep" > "$gradle"
run "without transform (warm)"; run "without transform (warm)"; run "without transform (warm)"
cp "$gradle.keep" "$gradle"
for n in 1 2 3; do touch "$jar"; run "with transform (cold transform cache)"; done
for n in 1 2 3; do run "with transform (warm transform cache)"; done
mv "$gradle.keep" "$gradle"
