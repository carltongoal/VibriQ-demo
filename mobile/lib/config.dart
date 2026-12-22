/// The backend's address, supplied with `--dart-define-from-file=config.json`. The app
/// contains no key or password: users sign in, and only their session is stored.
const apiBase = String.fromEnvironment('VIBRIQ_API_BASE');

const recordDuration = Duration(seconds: 30);

/// A request, not a guarantee: the phone may deliver a different rate. The backend works
/// from the recorded timestamps.
const samplingPeriod = Duration(milliseconds: 10);
