#!/bin/sh
# THROWAWAY SPIKE (BKB-228, S3). Runs the image feed scenario on a device, several times per
# mode, and prints completion time, CPU ticks and Java heap for each run.
# Usage: s3-run.sh <serial> <package> <activity> <runs>
# Needs: Metro serving the spike scene, `adb reverse` for the Metro and image server ports.
set -eu
serial="$1"; app="$2"; activity="$3"; runs="$4"
here=$(cd "$(dirname "$0")" && pwd)
adb="adb -s $serial"

wait_for() {  # wait_for <pattern> <seconds>
  i=0
  until $adb logcat -d -s ReactNativeJS:V | grep -q "$1"; do
    i=$((i + 1)); [ "$i" -gt $(($2 * 4)) ] && return 1; sleep 0.25
  done
}

ticks() {  # utime + stime of the app process, in clock ticks
  pid=$($adb shell pidof "$app" | tr -d '\r')
  $adb shell cat "/proc/$pid/stat" | awk '{print $14 + $15}'
}

one_run() {  # one_run <scenario>
  lsof -ti tcp:8099 | xargs kill 2>/dev/null || true
  (node "$here/image-server.mjs" 8099 "$1" >/dev/null 2>&1 &)
  sleep 2
  $adb shell am force-stop "$app"; $adb logcat -c
  $adb shell am start -n "$app/$activity" >/dev/null
  wait_for "SPIKE scenario" 60
  t0=$(ticks)
  wait_for "SPIKE feed done" 90
  t1=$(ticks)
  done_line=$($adb logcat -d -s ReactNativeJS:V | grep "SPIKE feed done" | tail -1 | sed 's/.*SPIKE/SPIKE/')
  heap=$($adb shell dumpsys meminfo "$app" | awk '/Java Heap:/ {print $3; exit}')
  echo "$1 | $done_line | cpuTicks=$((t1 - t0)) | javaHeapKB=$heap"
}

for n in $(seq "$runs"); do
  one_run "feed,tap=on,log=off"
  one_run "feed,tap=off,log=off"
done
