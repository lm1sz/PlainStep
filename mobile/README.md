# Mobile tests (Maestro)

Flows live in `.maestro/flows/` as plain YAML and run on **both Android and iOS**
against Sauce Labs' public [My Demo App (React Native)](https://github.com/saucelabs/my-demo-app-rn/releases/tag/v1.3.0),
which uses the same app id (`com.saucelabs.mydemoapp.rn`) on both platforms.

## Run locally

```bash
# 1. Install Maestro (macOS / Linux / WSL), the same version CI uses
#    (MAESTRO_VERSION in .github/workflows/mobile.yml)
curl -fsSL "https://get.maestro.mobile.dev" | MAESTRO_VERSION=2.13.0 bash

# 2. Get the demo app
./mobile/scripts/download-apps.sh

# 3a. Android: start an emulator, then
adb install mobile/apps/MyDemoAppRN.apk
# 3b. iOS (macOS only): boot a simulator, then
xcrun simctl install booted mobile/apps/MyRNDemoApp.app

# 4. Run every flow on the connected device
maestro test mobile/.maestro
```

## Build a test without code

Run `maestro studio`, click elements on the live device screen and copy the
generated commands into a new file in `.maestro/flows/`.

## iOS note

Open-source Maestro drives iOS **simulators**. Real-iPhone runs are not
officially supported yet; use Appium's XCUITest driver for those if needed.
