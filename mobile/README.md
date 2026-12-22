# VibriQ mobile app

Records 30 seconds of acceleration, uploads it and shows the server's result.

## Build

The platform folders are generated, not stored. With Flutter 3.38 or later, run this once in the `mobile` folder:

```
flutter create --platforms android,ios --project-name vibriq --org com.example .
```

Delete the generated `test/widget_test.dart`, which tests Flutter's template app and does not compile here. Then add to the generated projects:

- **Android**, for release builds: `<uses-permission android:name="android.permission.INTERNET"/>` in `android/app/src/main/AndroidManifest.xml`.
- **iOS**: an `NSMotionUsageDescription` entry in `ios/Runner/Info.plist`. Without it, iOS closes the app when it reads the sensor.

Create `config.json`, which Git ignores:

```json
{
  "VIBRIQ_API_BASE": "http://10.0.2.2:8000",
  "VIBRIQ_UPLOAD_KEY": "the backend's upload key"
}
```

`10.0.2.2` is the host machine as seen from the Android emulator. Use HTTPS for anything other than local testing.

```
flutter run --dart-define-from-file=config.json
```

**The upload key is not secret.** Anyone with the app can extract it. The backend accepts it only for uploads and for reading a result by its random id. A public release would need per-user sign-in.

## Sampling

The app asks for a reading every 10 ms. Android and iOS treat this as a request, and the rate achieved varies between phones. Each sample carries the sensor's own timestamp, the app shows the rate it achieved, and the backend uses only the measured rate.

The current code has been analysed and tested with simulated sensor events. It has not yet been run on a phone.

## Checks

```
flutter analyze
flutter test
```
