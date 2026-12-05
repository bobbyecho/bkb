#!/bin/sh
# THROWAWAY SPIKE (BKB-224, S2). Downloads the library versions named in docs/NETWORK-IMAGES-SPIKE.md
# from Maven Central and Google Maven into <dir> and prints the signatures the plan depends on.
# Usage: api-probe.sh <empty-dir>
set -eu
dir="$1"; mkdir -p "$dir"; cd "$dir"
central=https://repo1.maven.org/maven2
google=https://dl.google.com/dl/android/maven2
get() { [ -f "$(basename "$2")" ] || curl -sfL "$1/$2" -o "$(basename "$2")"; }
jar_of() {  # jar_of <aar> <name>: classes.jar of an AAR as <name>.jar
  [ -f "$2.jar" ] || { mkdir -p "x-$2" && unzip -q -o "$1" classes.jar -d "x-$2" && mv "x-$2/classes.jar" "$2.jar"; }
}

get $central com/squareup/okhttp3/okhttp/3.12.12/okhttp-3.12.12.jar
get $central com/squareup/okhttp3/okhttp/4.9.2/okhttp-4.9.2.jar
get $central com/squareup/okhttp3/okhttp-jvm/5.5.1/okhttp-jvm-5.5.1.jar
for v in 2.0.0 2.5.0 3.7.0; do
  get $central com/facebook/fresco/imagepipeline/$v/imagepipeline-$v.aar; jar_of imagepipeline-$v.aar imagepipeline-$v
  get $central com/facebook/fresco/fresco/$v/fresco-$v.aar; jar_of fresco-$v.aar fresco-$v
done
for v in 4.8.0 4.9.0 5.0.5; do
  get $central com/github/bumptech/glide/glide/$v/glide-$v.aar; jar_of glide-$v.aar glide-$v
done
get $central io/coil-kt/coil-base/2.7.0/coil-base-2.7.0.aar; jar_of coil-base-2.7.0.aar coil-2.7.0
get $central io/coil-kt/coil3/coil-core-android/3.6.3/coil-core-android-3.6.3.aar; jar_of coil-core-android-3.6.3.aar coil-3.6.3
get $central com/squareup/picasso/picasso/2.8/picasso-2.8.aar; jar_of picasso-2.8.aar picasso-2.8
get $central com/squareup/picasso3/picasso/3.0.0-alpha06/picasso-3.0.0-alpha06.aar; jar_of picasso-3.0.0-alpha06.aar picasso3

echo "== OkHttp: the members the interceptor and the tap use"
for j in okhttp-3.12.12.jar okhttp-4.9.2.jar okhttp-jvm-5.5.1.jar; do
  echo "-- $j"
  javap -cp $j okhttp3.Response | grep -E " (code|cacheResponse|networkResponse|priorResponse|protocol|headers|body|newBuilder)\("
  javap -cp $j okhttp3.Request | grep -E " (tag|url|method|headers)\("
  javap -cp $j 'okhttp3.OkHttpClient$Builder' | grep -E " (build|interceptors|addInterceptor)\("
  javap -cp $j 'okhttp3.Interceptor$Chain' | grep -E " call\("
done
echo "== Fresco: builder, listeners, image origin"
for v in 2.0.0 2.5.0 3.7.0; do
  echo "-- $v"
  javap -cp imagepipeline-$v.jar 'com.facebook.imagepipeline.core.ImagePipelineConfig$Builder' | grep -E "build\(|setRequestListener"
  for c in RequestListener RequestListener2; do
    printf "   %s: " $c; javap -cp imagepipeline-$v.jar com.facebook.imagepipeline.listener.$c >/dev/null 2>&1 && echo present || echo absent
  done
  javap -cp fresco-$v.jar com.facebook.drawee.backends.pipeline.info.ImageOriginListener | grep abstract
done
echo "== Glide: addGlobalRequestListener and GlideBuilder.build"
for v in 4.8.0 4.9.0 5.0.5; do
  printf "%s: " $v; javap -cp glide-$v.jar com.bumptech.glide.GlideBuilder | grep -E "addGlobalRequestListener|Glide build\(" | tr '\n' ' '; echo
done
echo "== Coil"
javap -cp coil-2.7.0.jar 'coil.ImageLoader$Builder' | grep -E "build\(|eventListener"
javap -cp coil-2.7.0.jar coil.EventListener | head -3
javap -cp coil-3.6.3.jar 'coil3.ImageLoader$Builder' | grep -E "build\(|eventListener"
javap -cp coil-3.6.3.jar coil3.EventListener | head -3
echo "== Picasso"
javap -cp picasso-2.8.jar 'com.squareup.picasso.Picasso$Builder' | grep -E "listener|build\("
javap -cp picasso-2.8.jar 'com.squareup.picasso.Picasso$Listener' | grep abstract
javap -cp picasso3.jar 'com.squareup.picasso3.Picasso$Builder' | grep -E "addEventListener|listener|build\("
