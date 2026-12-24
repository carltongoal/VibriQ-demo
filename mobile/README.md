# VibriQ mobile app

Signs in, records 30 seconds of acceleration, uploads it and shows the server's result.

## Run

This needs Flutter 3.38 or later and a running backend. Create `config.json`, which Git ignores:

```json
{ "VIBRIQ_API_BASE": "http://10.0.2.2:8000" }
```

`10.0.2.2` is the host machine as seen from the Android emulator. Release builds accept only an HTTPS address.

```
flutter run --dart-define-from-file=config.json
```

Sign in with an account that is an operator of at least one site, such as the [demo account](../docs/setup-and-testing.md#getting-started).

## Session

The app contains no key or password. Signing in returns a session token, which is stored in the Android Keystore or iOS Keychain and left out of device backups. Signing out revokes it on the server and removes it from the phone. If the server refuses the token, the app returns to the sign-in page.

## Sampling

The app asks for a reading every 10 ms. Android and iOS treat this as a request, and the rate achieved varies between phones. Each sample carries the sensor's own timestamp, the app shows the rate it achieved, and the backend uses only the measured rate.

The app keeps the screen on, because a phone stops the sensor when it locks. A recording also stops if the user leaves the app, since the rest of it would be missing.

A recording is kept in memory until the server has accepted it. If the upload fails three times or the session has ended, it has to be made again.

## Checks

```
flutter analyze
flutter test
flutter build apk --debug --dart-define-from-file=config.json
```

The release build is unsigned. Its application id, `demo.vibriq`, is a placeholder. Add a signing configuration and an id of your own before distributing it.

The tests use simulated sensor readings and do not run on a phone.
