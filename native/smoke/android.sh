#!/usr/bin/env bash
# Emulator checks (.github/workflows/mobile-android.yml): app and camera use the demo APK, health the Health Connect preview.
set -uo pipefail
part=$1
mkdir -p smoke-out
failed=0
if [ "$part" = health ]; then
  adb install android/app/build/outputs/apk/health/debug/*.apk && adb install -t android/app/build/outputs/apk/androidTest/health/debug/*.apk || exit 1
  timeout 300 adb shell am instrument -w -r ch.mylvl.app.test/androidx.test.runner.AndroidJUnitRunner | tee smoke-out/health.txt
  grep -q "^OK (2 tests)" smoke-out/health.txt && ! grep -q "INSTRUMENTATION_STATUS_CODE: -[1-4]" smoke-out/health.txt || failed=1
else
  adb install -r apk/demo/*.apk || exit 1
fi
timeout 900 node native/smoke/android.mjs "$part" || failed=1
adb logcat -d -t 400 AndroidRuntime:E chromium:E '*:S' > smoke-out/logcat.txt
exit $failed
