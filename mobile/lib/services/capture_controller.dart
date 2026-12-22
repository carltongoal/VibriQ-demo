import 'dart:async';

import 'package:flutter/foundation.dart';

import '../config.dart';
import '../models/processing_result.dart';
import '../models/site.dart';
import 'api_client.dart';
import 'sensor_service.dart';
import 'upload_service.dart';

enum CapturePhase { idle, recording, uploading, processing, done, error }

/// Runs a capture from recording to the backend's outcome.
class CaptureController extends ChangeNotifier {
  final SensorService _sensor;
  final UploadService _uploader;

  Timer? _countdown;
  bool _disposed = false;

  /// Never empty.
  final List<Site> sites;
  Site target;
  CapturePhase phase = CapturePhase.idle;
  int remainingSeconds = recordDuration.inSeconds;

  /// Set in [CapturePhase.done].
  ProcessingResult? result;

  /// Set in [CapturePhase.error].
  String? errorMessage;

  /// Achieved rate of the last recording, in Hz.
  double? sampleRateHz;

  CaptureController({
    required this.sites,
    required SensorService sensor,
    required UploadService uploader,
  }) : target = sites.first,
       _sensor = sensor,
       _uploader = uploader;

  bool get isRecording => phase == CapturePhase.recording;

  bool get isBusy =>
      phase == CapturePhase.uploading || phase == CapturePhase.processing;

  double get progress => 1 - remainingSeconds / recordDuration.inSeconds;

  void selectTarget(Site value) {
    if (isRecording || isBusy) return;
    target = value;
    notifyListeners();
  }

  void start() {
    if (isRecording || isBusy) return;
    remainingSeconds = recordDuration.inSeconds;
    result = null;
    errorMessage = null;
    sampleRateHz = null;
    _setPhase(CapturePhase.recording);

    _sensor.start(onError: (_) => _sensorFailed());
    _countdown = Timer.periodic(const Duration(seconds: 1), (_) {
      remainingSeconds--;
      if (remainingSeconds <= 0) {
        unawaited(stopAndUpload());
      } else {
        notifyListeners();
      }
    });
  }

  Future<void> stopAndUpload() async {
    if (!isRecording) return;
    _countdown?.cancel();
    _setPhase(CapturePhase.uploading);
    final recording = _sensor.stop();
    sampleRateHz = recording.sampleRateHz;
    if (recording.samples.isEmpty) {
      _fail('No accelerometer readings were received.');
      return;
    }

    try {
      final accepted = await _uploader.upload(recording, target.id);
      _setPhase(CapturePhase.processing);
      final outcome = await _uploader.waitForOutcome(accepted);
      switch (outcome.status) {
        case ResultStatus.rejected || ResultStatus.failed:
          _fail(outcome.detail ?? 'The recording could not be processed.');
        case ResultStatus.complete || ResultStatus.processing:
          result = outcome;
          _setPhase(CapturePhase.done);
      }
    } on ApiException catch (e) {
      _fail(e.message);
    }
  }

  /// Discards the recording. Nothing is uploaded.
  void cancel() {
    if (!isRecording) return;
    _stopSensor();
    remainingSeconds = recordDuration.inSeconds;
    _setPhase(CapturePhase.idle);
  }

  /// Called when the app leaves the screen. The phone then stops or slows its sensors, so the
  /// rest of the recording would be missing.
  void interrupt() {
    if (!isRecording) return;
    _stopSensor();
    _fail(
      'The recording stopped because VibriQ left the screen. Nothing was uploaded.',
    );
  }

  void _sensorFailed() {
    if (!isRecording) return;
    _stopSensor();
    _fail('This device has no usable accelerometer.');
  }

  void _stopSensor() {
    _countdown?.cancel();
    _sensor.stop();
  }

  void _fail(String message) {
    errorMessage = message;
    _setPhase(CapturePhase.error);
  }

  void _setPhase(CapturePhase value) {
    phase = value;
    if (!_disposed) notifyListeners();
  }

  @override
  void dispose() {
    _disposed = true;
    _stopSensor();
    super.dispose();
  }
}
