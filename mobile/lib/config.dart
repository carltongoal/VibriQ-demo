/// Build-time settings, supplied with `--dart-define-from-file=config.json`.
///
/// The upload key is compiled into the app and can be extracted from it, so it is not a
/// secret. The backend accepts it only for uploads and for reading an upload's result.
library;

const apiBase = String.fromEnvironment('VIBRIQ_API_BASE');
const uploadKey = String.fromEnvironment('VIBRIQ_UPLOAD_KEY');

const recordDuration = Duration(seconds: 30);

/// A request, not a guarantee: the phone may deliver a different rate. The backend works
/// from the recorded timestamps.
const samplingPeriod = Duration(milliseconds: 10);
