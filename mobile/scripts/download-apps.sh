#!/usr/bin/env bash
# Downloads the public Sauce Labs demo app builds used by the mobile flows and
# checks each file against a pinned SHA-256, so a changed or broken release
# asset fails here instead of being installed.
set -euo pipefail
VERSION="v1.3.0"
BASE="https://github.com/saucelabs/my-demo-app-rn/releases/download/${VERSION}"
APK_SHA256="703fe31311b9ff16557264f23d581ad95bf9bd4cb8f2897e52cdd20b5d49a407"
IOS_ZIP_SHA256="a3925c6ece9e85695b3fba001560f8f59e4162cb511058c058bcbc2271429a6e"
DIR="$(cd "$(dirname "$0")/.." && pwd)/apps"
mkdir -p "$DIR"

verify() { # file expected-sha256
  local actual
  if command -v sha256sum >/dev/null; then actual="$(sha256sum "$1" | cut -d' ' -f1)"
  else actual="$(shasum -a 256 "$1" | cut -d' ' -f1)"; fi
  if [[ "$actual" != "$2" ]]; then
    echo "Checksum mismatch for $1: expected $2, got $actual" >&2
    rm -f "$1"
    exit 1
  fi
}

curl -fsSL -o "$DIR/MyDemoAppRN.apk" "$BASE/Android-MyDemoAppRN.1.3.0.build-244.apk"
verify "$DIR/MyDemoAppRN.apk" "$APK_SHA256"
echo "Android app: $DIR/MyDemoAppRN.apk (SHA-256 ok)"

if [[ "$(uname)" == "Darwin" ]]; then
  curl -fsSL -o "$DIR/ios-sim.zip" "$BASE/iOS-Simulator-MyRNDemoApp.1.3.0-162.zip"
  verify "$DIR/ios-sim.zip" "$IOS_ZIP_SHA256"
  unzip -oq "$DIR/ios-sim.zip" -d "$DIR"
  rm "$DIR/ios-sim.zip"
  APP_PATH="$(find "$DIR" -maxdepth 2 -name '*.app' -type d | head -1)"
  if [[ -n "$APP_PATH" && "$APP_PATH" != "$DIR/MyRNDemoApp.app" ]]; then
    rm -rf "$DIR/MyRNDemoApp.app" && mv "$APP_PATH" "$DIR/MyRNDemoApp.app"
  fi
  echo "iOS simulator app: $DIR/MyRNDemoApp.app (SHA-256 ok)"
fi
