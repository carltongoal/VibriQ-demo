import 'dart:async';

import 'package:sensors_plus/sensors_plus.dart';

import '../config.dart';
import '../models/recording.dart';

/// Collects accelerometer readings between [start] and [stop].
class SensorService {
  final Stream<AccelerometerEvent> Function() _openStream;
  StreamSubscription<AccelerometerEvent>? _subscription;
  List<Sample> _samples = [];
  DateTime? _startedAt;

  SensorService({Stream<AccelerometerEvent> Function()? openStream})
    : _openStream = openStream ?? _accelerometer;

  static Stream<AccelerometerEvent> _accelerometer() =>
      accelerometerEventStream(samplingPeriod: samplingPeriod);

  void start({required void Function(Object error) onError}) {
    final samples = _samples = <Sample>[];
    _startedAt = null;
    _subscription = _openStream().listen((event) {
      // The event carries the sensor's own timestamp. The time at which Dart receives
      // it also includes a varying delivery delay.
      final start = _startedAt ??= event.timestamp;
      final elapsed = event.timestamp.difference(start);
      samples.add(
        Sample(
          elapsed.inMicroseconds / Duration.microsecondsPerSecond,
          event.x,
          event.y,
          event.z,
        ),
      );
    }, onError: onError);
  }

  /// Ends the recording. No readings are added after this returns.
  Recording stop() {
    unawaited(_subscription?.cancel());
    _subscription = null;
    return Recording(_samples, startedAt: _startedAt);
  }
}
