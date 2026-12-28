#!/bin/bash
# Runs on the emulator in CI: opens the site started in CI in the app, then runs test.mjs. Keeps pictures and a log either way.
keep() {
  adb exec-out screencap -p > screen.png
  adb logcat -d | grep -E "Khata|khata|chromium|AndroidRuntime|cr_|ANR in" | tail -300 > log.txt; echo "end of log" >> log.txt
}
trap keep EXIT
adb shell settings put global hide_error_dialogs 1 # "System UI isn't responding" on a slow machine would cover the app
adb reverse tcp:3000 tcp:3000
adb install local.apk
adb shell am start -W -n app.khata/.Main
for _ in $(seq 24); do
  sleep 4
  adb shell uiautomator dump /sdcard/ui.xml >/dev/null; adb pull /sdcard/ui.xml ui.xml >/dev/null
  grep -q Password ui.xml && break
  # One that was already up when the setting above was made stays there, so it is closed by its own button.
  at=$(grep -o 'resource-id="android:id/aerr_close"[^>]*bounds="\[[0-9]*,[0-9]*\]\[[0-9]*,[0-9]*\]"' ui.xml | grep -o '[0-9]*,[0-9]*' | tr ',\n' '  ')
  if [ -n "$at" ]; then
    grep -o 'text="[^"]*respon[^"]*"' ui.xml
    set -- $at; adb shell input tap $((($1 + $3) / 2)) $((($2 + $4) / 2))
  fi
done
if ! grep -q Password ui.xml; then echo "The site did not show in the app. On screen:"; grep -o 'text="[^"]\+"' ui.xml; adb logcat -d | grep -E "chromium|AndroidRuntime|ANR in" | tail -30; exit 1; fi
adb exec-out screencap -p > sms-0-sign-in.png
node android/test.mjs
