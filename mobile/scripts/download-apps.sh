#!/usr/bin/env bash
# Downloads the public Sauce Labs demo app builds used by the mobile flows.
set -euo pipefail
VERSION="v1.3.0"
BASE="https://github.com/saucelabs/my-demo-app-rn/releases/download/${VERSION}"
DIR="$(cd "$(dirname "$0")/.." && pwd)/apps"
mkdir -p "$DIR"

curl -fsSL -o "$DIR/MyDemoAppRN.apk" "$BASE/Android-MyDemoAppRN.1.3.0.build-244.apk"
echo "Android app: $DIR/MyDemoAppRN.apk"

if [[ "$(uname)" == "Darwin" ]]; then
  curl -fsSL -o "$DIR/ios-sim.zip" "$BASE/iOS-Simulator-MyRNDemoApp.1.3.0-162.zip"
  unzip -oq "$DIR/ios-sim.zip" -d "$DIR"
  rm "$DIR/ios-sim.zip"
  APP_PATH="$(find "$DIR" -maxdepth 2 -name '*.app' -type d | head -1)"
  if [[ -n "$APP_PATH" && "$APP_PATH" != "$DIR/MyRNDemoApp.app" ]]; then
    rm -rf "$DIR/MyRNDemoApp.app" && mv "$APP_PATH" "$DIR/MyRNDemoApp.app"
  fi
  echo "iOS simulator app: $DIR/MyRNDemoApp.app"
fi
