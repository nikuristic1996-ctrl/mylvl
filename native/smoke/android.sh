#!/usr/bin/env bash
# Emulator checks (.github/workflows/mobile-android.yml): app and camera use the demo APK, health the Health Connect preview.
set -uo pipefail
part=$1
mkdir -p smoke-out
failed=0
# On this image every process, even the phone and the settings, is connected to the font service of Google Play services.
# They restart at some point after the boot, and Android then ends all connected apps. MYLVL does not need them.
adb shell pm disable-user --user 0 com.google.android.gms || exit 1
sleep 10
# "Pixel Launcher isn't responding" would cover the dialog of Health Connect. MYLVL itself would then be ended, which the checks notice.
if [ "$part" = health ]; then adb shell settings put global hide_error_dialogs 1 || exit 1; fi
if [ "$part" = health ]; then
  adb install android/app/build/outputs/apk/health/debug/*.apk && adb install -t android/app/build/outputs/apk/androidTest/health/debug/*.apk || exit 1
  timeout 300 adb shell am instrument -w -r ch.mylvl.app.test/androidx.test.runner.AndroidJUnitRunner | tee smoke-out/health.txt
  grep -q "^OK (2 tests)" smoke-out/health.txt && ! grep -q "INSTRUMENTATION_STATUS_CODE: -[1-4]" smoke-out/health.txt || failed=1
else
  adb install -r apk/demo/*.apk || exit 1
  # Software graphics that survive the pose model are slow: a quarter of the pixels, the same page layout.
  if [ "$part" = camera ]; then adb shell wm size 540x1200; adb shell wm density 210; sleep 5; fi
fi
timeout 900 node native/smoke/android.mjs "$part" || failed=1
adb logcat -d -t 400 AndroidRuntime:E chromium:E '*:S' > smoke-out/logcat.txt
exit $failed
