#!/usr/bin/env bash
# Emulator checks of the demo APK and the Health Connect reader (.github/workflows/mobile-android.yml).
set -uo pipefail
mkdir -p smoke-out
failed=0
adb install -r apk/demo/*.apk || exit 1
node native/smoke/android.mjs || failed=1
adb logcat -d -t 400 AndroidRuntime:E chromium:E '*:S' > smoke-out/logcat.txt
adb uninstall ch.mylvl.app
adb install android/app/build/outputs/apk/health/debug/*.apk && adb install -t android/app/build/outputs/apk/androidTest/health/debug/*.apk || failed=1
adb shell am instrument -w -r ch.mylvl.app.test/androidx.test.runner.AndroidJUnitRunner | tee smoke-out/health.txt
grep -q "^OK (2 tests)" smoke-out/health.txt && ! grep -q "INSTRUMENTATION_STATUS_CODE: -[1-4]" smoke-out/health.txt || failed=1
node native/smoke/android.mjs health || failed=1
exit $failed
