#!/bin/bash
# Makes the key that signs your Android app, once. Needs Java. The folder it writes to is never committed.
# Every later version must be signed with this same key, or phones refuse the update, so keep a copy somewhere safe.
set -euo pipefail
cd "$(dirname "$0")/.."
if [ -e android-signing/khata.jks ]; then echo "android-signing/khata.jks is already there. Keep using it."; exit 1; fi
mkdir -p android-signing
password=$(head -c 24 /dev/urandom | base64 | tr -d '/+=')
export password
keytool -genkeypair -keystore android-signing/khata.jks -alias khata -keyalg RSA -keysize 3072 -validity 20000 -storepass:env password -keypass:env password -dname "CN=Khata" >/dev/null 2>&1
printf '%s' "$password" > android-signing/ANDROID_KEYSTORE_PASSWORD.txt
base64 < android-signing/khata.jks | tr -d '\n' > android-signing/ANDROID_KEYSTORE_BASE64.txt
echo "Made. In your GitHub repository open Settings, Secrets and variables, Actions, and add two secrets."
echo "Each is named after a file in android-signing/ (without .txt) and holds what is in that file."
